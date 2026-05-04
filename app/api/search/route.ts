import { NextRequest, NextResponse } from "next/server";
import { mergePapersForIngest } from "@/lib/merge-search-papers";
import { generateEmbeddings, generateQueryEmbedding } from "@/lib/embeddings";
import {
  type SearchResult as QdrantSearchHit,
  hydratePayloadsFromStore,
  paperPayloadToSearchResult,
  searchPapers,
  upsertPapers,
} from "@/lib/qdrant";
import {
  fetchPaperByArxivId,
  searchPapers as searchS2,
  type SearchResult,
} from "@/lib/semantic-scholar";

export async function POST(req: NextRequest) {
  const { query, maxResults = 20, venue, year } = await req.json();

  if (!query || typeof query !== "string") {
    return NextResponse.json({ error: "query is required" }, { status: 400 });
  }

  const queryEmbedding = await generateQueryEmbedding(query);

  const embedCap = Math.min(80, Math.max(maxResults * 3, 40));

  const s2Promise = searchS2({
    query,
    limit: Math.min(embedCap, 100),
    venue: venue || undefined,
    year: year || undefined,
  }).catch((err): SearchResult => {
    console.warn("Semantic Scholar failed:", err);
    return { papers: [], total: 0, offset: 0, next: null };
  });

  const s2Result = await s2Promise;

  const papers = mergePapersForIngest(s2Result.papers).slice(0, embedCap);

  if (papers.length > 0) {
    const texts = papers.map((p) => `${p.title} ${p.abstract}`);
    const embeddings = await generateEmbeddings(texts);
    const papersWithEmbeddings = papers.map((paper, i) => ({
      paper,
      embedding: embeddings[i],
    }));
    await upsertPapers(papersWithEmbeddings);
  }

  const papersRanked = await hydratePayloadsFromStore(papers);

  // Pure vector top-K across the *whole* collection often misses highly cited classics:
  // many unrelated papers can embed closer to the query than an older foundational paper.
  const vectorLimit = Math.min(400, Math.max(100, maxResults * 15));
  const vectorHits = await searchPapers(queryEmbedding, vectorLimit);
  const topVectorScore =
    vectorHits.length > 0 ? Math.max(...vectorHits.map((h) => h.score)) : 1;

  const batchSorted = [...papersRanked].sort(
    (a, b) => (b.citationCount ?? 0) - (a.citationCount ?? 0)
  );

  const byPointId = new Map<string, QdrantSearchHit>();
  for (const p of batchSorted) {
    const sr = paperPayloadToSearchResult(p, topVectorScore + 0.02);
    byPointId.set(sr.id, sr);
  }
  for (const h of vectorHits) {
    if (!byPointId.has(h.id)) byPointId.set(h.id, h);
  }

  const merged = [...byPointId.values()];
  const sliced = merged.slice(0, maxResults);
  const results = await enrichZeroCitationsFromS2(sliced);

  return NextResponse.json({ papers: results });
}

const ARXIV_NUMERIC_ID = /^\d{4}\.\d{5}$/;

/** Backfill citation counts when Qdrant still has 0 (e.g. row was overwritten before merge-on-upsert). Rate-limited S2 calls per request. */
async function enrichZeroCitationsFromS2(
  hits: QdrantSearchHit[]
): Promise<QdrantSearchHit[]> {
  const maxLookups = 12;
  let n = 0;
  const out: QdrantSearchHit[] = [];

  for (const r of hits) {
    if (
      n < maxLookups &&
      r.citationCount === 0 &&
      r.arxivId &&
      ARXIV_NUMERIC_ID.test(r.arxivId.split("v")[0])
    ) {
      n++;
      const s2 = await fetchPaperByArxivId(r.arxivId).catch(() => null);
      if (s2) {
        out.push({
          ...r,
          citationCount: Math.max(r.citationCount, s2.citationCount),
          venue: r.venue || s2.venue,
          tldr: r.tldr || s2.tldr,
        });
        continue;
      }
    }
    out.push(r);
  }

  return out;
}
