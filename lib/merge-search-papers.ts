import type { PaperPayload } from "@/lib/qdrant";
import type { S2Paper } from "@/lib/semantic-scholar";

/** Normalize ArXiv id for deduping (new-format numeric ids, strip version). */
export function canonicalArxivId(raw: string | undefined): string | null {
  if (!raw) return null;
  const n = raw.replace(/^arxiv:/i, "").trim();
  if (!/^\d{4}\.\d{5}/.test(n)) return null;
  return n.split("v")[0] ?? null;
}

/**
 * Qdrant point id should use ArXiv id when available so the same preprint always
 * maps to one point (S2 corpus id alone is a different string).
 */
export function s2PaperToQdrantPayload(p: S2Paper): PaperPayload {
  const ax = canonicalArxivId(p.arxivId);
  const id = ax ?? p.id;
  return {
    id,
    title: p.title,
    abstract: p.abstract,
    authors: p.authors,
    publishedDate: p.publicationDate,
    pdfUrl: p.pdfUrl,
    venue: p.venue,
    year: p.year,
    citationCount: p.citationCount,
    tldr: p.tldr,
    categories: p.fieldsOfStudy,
    arxivId: ax ?? p.arxivId,
  };
}

/**
 * Deduplicates by canonical id and merges duplicate S2 rows (e.g. bulk pagination).
 */
export function mergePapersForIngest(s2: S2Paper[]): PaperPayload[] {
  const m = new Map<string, PaperPayload>();

  for (const p of s2) {
    const pl = s2PaperToQdrantPayload(p);
    const ex = m.get(pl.id);
    if (!ex) {
      m.set(pl.id, pl);
      continue;
    }
    m.set(pl.id, {
      ...ex,
      ...pl,
      title: pl.title || ex.title,
      abstract: pl.abstract || ex.abstract,
      authors: pl.authors?.length ? pl.authors : ex.authors,
      publishedDate: pl.publishedDate || ex.publishedDate,
      pdfUrl: pl.pdfUrl || ex.pdfUrl,
      venue: pl.venue || ex.venue,
      year: pl.year ?? ex.year,
      citationCount: Math.max(pl.citationCount ?? 0, ex.citationCount ?? 0),
      tldr: pl.tldr || ex.tldr,
      categories: (pl.categories?.length ? pl.categories : ex.categories) ?? [],
      arxivId: pl.arxivId || ex.arxivId,
    });
  }

  return [...m.values()];
}
