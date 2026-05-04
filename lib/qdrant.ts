import { QdrantClient } from "@qdrant/js-client-rest";
import { v5 as uuidv5 } from "uuid";

const UUID_NAMESPACE = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";

const client = new QdrantClient({
  url: process.env.QDRANT_URL || "http://localhost:6333",
});

const COLLECTION = process.env.QDRANT_COLLECTION || "arxiv_papers";
const VECTOR_SIZE = 1536;

export async function ensureCollection(): Promise<void> {
  const collections = await client.getCollections();
  const exists = collections.collections.some((c) => c.name === COLLECTION);
  if (exists) return;

  await client.createCollection(COLLECTION, {
    vectors: {
      size: VECTOR_SIZE,
      distance: "Cosine",
    },
  });
}

export function paperToPointId(paperId: string): string {
  return uuidv5(paperId, UUID_NAMESPACE);
}

export interface PaperPayload {
  id: string;
  title: string;
  abstract: string;
  authors: string[];
  publishedDate: string;
  pdfUrl: string;
  comment?: string;
  categories?: string[];
  venue?: string;
  year?: number | null;
  citationCount?: number;
  tldr?: string;
  arxivId?: string;
}

export interface PaperWithEmbedding {
  paper: PaperPayload;
  embedding: number[];
}

/** When re-indexing from search, sparse rows may have citationCount 0 — never wipe richer fields already stored. */
function mergePayloadWithExisting(
  incoming: Record<string, unknown>,
  existing: Record<string, unknown> | undefined
): Record<string, unknown> {
  if (!existing) return incoming;

  const ic = (incoming.citationCount as number) ?? 0;
  const ec = (existing.citationCount as number) ?? 0;
  const iv = String(incoming.venue ?? "").trim();
  const ev = String(existing.venue ?? "").trim();
  const it = String(incoming.tldr ?? "").trim();
  const et = String(existing.tldr ?? "").trim();

  return {
    ...incoming,
    citationCount: Math.max(ic, ec),
    venue: iv.length > 0 ? iv : ev,
    tldr: it.length > 0 ? it : et,
    year: incoming.year ?? existing.year ?? null,
  };
}

export async function upsertPapers(
  papers: PaperWithEmbedding[]
): Promise<void> {
  if (papers.length === 0) return;

  await ensureCollection();

  const ids = papers.map(({ paper }) => paperToPointId(paper.id));
  const existingByPointId = new Map<string, Record<string, unknown>>();
  const RETRIEVE_BATCH = 100;
  for (let i = 0; i < ids.length; i += RETRIEVE_BATCH) {
    const slice = ids.slice(i, i + RETRIEVE_BATCH);
    const rows = await client.retrieve(COLLECTION, {
      ids: slice,
      with_payload: true,
    });
    for (const row of rows) {
      if (row.payload) {
        existingByPointId.set(String(row.id), row.payload as Record<string, unknown>);
      }
    }
  }

  const points = papers.map(({ paper, embedding }) => {
    const id = paperToPointId(paper.id);
    const incoming: Record<string, unknown> = {
      paperId: paper.id,
      arxivId: paper.arxivId ?? paper.id,
      title: paper.title,
      abstract: paper.abstract,
      authors: paper.authors,
      publishedDate: paper.publishedDate,
      pdfUrl: paper.pdfUrl,
      comment: paper.comment ?? "",
      categories: paper.categories ?? [],
      venue: paper.venue ?? "",
      year: paper.year ?? null,
      citationCount: paper.citationCount ?? 0,
      tldr: paper.tldr ?? "",
    };
    const payload = mergePayloadWithExisting(incoming, existingByPointId.get(id));
    return { id, vector: embedding, payload };
  });

  const BATCH = 100;
  for (let i = 0; i < points.length; i += BATCH) {
    await client.upsert(COLLECTION, {
      wait: true,
      points: points.slice(i, i + BATCH),
    });
  }
}

export interface SearchResult {
  id: string;
  arxivId: string;
  title: string;
  abstract: string;
  authors: string[];
  publishedDate: string;
  pdfUrl: string;
  comment: string;
  categories: string[];
  venue: string;
  year: number | null;
  citationCount: number;
  tldr: string;
  score: number;
}

/**
 * Merge citation counts and venue metadata from stored Qdrant payloads into merge results.
 * Sparse rows may have citationCount 0 until enriched; prior ingests may already
 * have full S2-style counts on disk — needed so classics rank above unrelated vector hits.
 */
export async function hydratePayloadsFromStore(
  papers: PaperPayload[]
): Promise<PaperPayload[]> {
  if (papers.length === 0) return [];

  await ensureCollection();
  const pointIds = papers.map((p) => paperToPointId(p.id));
  const storedByPointId = new Map<string, Record<string, unknown>>();
  const BATCH = 100;

  for (let i = 0; i < pointIds.length; i += BATCH) {
    const slice = pointIds.slice(i, i + BATCH);
    const rows = await client.retrieve(COLLECTION, {
      ids: slice,
      with_payload: true,
    });
    for (const row of rows) {
      const id = String(row.id);
      if (row.payload) storedByPointId.set(id, row.payload as Record<string, unknown>);
    }
  }

  return papers.map((p) => {
    const pl = storedByPointId.get(paperToPointId(p.id));
    if (!pl) return p;

    const cc = (pl.citationCount as number) ?? 0;
    const venue = (pl.venue as string) ?? "";
    const yr = (pl.year as number | null | undefined) ?? null;
    const tldr = (pl.tldr as string) ?? "";

    return {
      ...p,
      citationCount: Math.max(p.citationCount ?? 0, cc),
      venue: p.venue && p.venue.length > 0 ? p.venue : venue,
      year: p.year ?? yr,
      tldr: p.tldr || tldr,
    };
  });
}

/** Build API/search card row from stored payload (uses Qdrant point id for URLs). */
export function paperPayloadToSearchResult(
  p: PaperPayload,
  score: number
): SearchResult {
  return {
    id: paperToPointId(p.id),
    arxivId: p.arxivId ?? "",
    title: p.title,
    abstract: p.abstract,
    authors: p.authors,
    publishedDate: p.publishedDate,
    pdfUrl: p.pdfUrl,
    comment: p.comment ?? "",
    categories: p.categories ?? [],
    venue: p.venue ?? "",
    year: p.year ?? null,
    citationCount: p.citationCount ?? 0,
    tldr: p.tldr ?? "",
    score,
  };
}

export async function getExistingIds(paperIds: string[]): Promise<Set<string>> {
  await ensureCollection();
  const pointIds = paperIds.map((id) => paperToPointId(id));
  const results = await client.retrieve(COLLECTION, { ids: pointIds, with_payload: false });
  const existingPointIds = new Set(results.map((p: { id: string | number }) => String(p.id)));
  return new Set(
    paperIds.filter((id) => existingPointIds.has(paperToPointId(id)))
  );
}

export async function searchPapers(
  queryVector: number[],
  limit: number = 20
): Promise<SearchResult[]> {
  await ensureCollection();

  const results = await client.query(COLLECTION, {
    query: queryVector,
    limit,
    with_payload: true,
  });

  return results.points.map((point) => {
    const p = point.payload as Record<string, unknown>;
    return {
      id: point.id as string,
      arxivId: (p.arxivId as string) || "",
      title: p.title as string,
      abstract: p.abstract as string,
      authors: (p.authors as string[]) || [],
      publishedDate: (p.publishedDate as string) || "",
      pdfUrl: (p.pdfUrl as string) || "",
      comment: (p.comment as string) || "",
      categories: (p.categories as string[]) || [],
      venue: (p.venue as string) || "",
      year: (p.year as number) ?? null,
      citationCount: (p.citationCount as number) ?? 0,
      tldr: (p.tldr as string) || "",
      score: point.score,
    };
  });
}
