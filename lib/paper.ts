import { QdrantClient } from "@qdrant/js-client-rest";
import { fetchPaperByArxivId } from "./semantic-scholar";
import type { PaperResult } from "./types";

const client = new QdrantClient({
  url: process.env.QDRANT_URL || "http://localhost:6333",
});

const COLLECTION = process.env.QDRANT_COLLECTION || "arxiv_papers";

export async function getPaperById(pointId: string): Promise<PaperResult | null> {
  try {
    const results = await client.retrieve(COLLECTION, {
      ids: [pointId],
      with_payload: true,
    });

    if (results.length === 0) return null;

    const point = results[0];
    const p = point.payload as Record<string, unknown>;

    let citationCount = (p.citationCount as number) ?? 0;
    let venue = (p.venue as string) || "";
    let tldr = (p.tldr as string) || "";
    let year = (p.year as number) ?? null;
    const arxivId = (p.arxivId as string) || "";

    if (citationCount === 0 && arxivId) {
      const s2 = await fetchPaperByArxivId(arxivId).catch(() => null);
      if (s2) {
        citationCount = s2.citationCount;
        venue = venue || s2.venue;
        tldr = tldr || s2.tldr;
        year = year ?? s2.year;
      }
    }

    return {
      id: point.id as string,
      arxivId,
      title: p.title as string,
      abstract: p.abstract as string,
      authors: (p.authors as string[]) || [],
      publishedDate: (p.publishedDate as string) || "",
      pdfUrl: (p.pdfUrl as string) || "",
      comment: (p.comment as string) || "",
      categories: (p.categories as string[]) || [],
      venue,
      year,
      citationCount,
      tldr,
      score: 1,
    };
  } catch {
    return null;
  }
}
