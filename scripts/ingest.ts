import dotenv from "dotenv";
dotenv.config();

import { mergePapersForIngest } from "../lib/merge-search-papers";
import { bulkSearchPapers, fetchPaperByArxivId } from "../lib/semantic-scholar";
import { generateEmbeddings } from "../lib/embeddings";
import { upsertPapers, ensureCollection } from "../lib/qdrant";

async function main() {
  const topic = process.argv[2];
  const maxResults = parseInt(process.argv[3] || "50", 10);

  if (!topic) {
    console.error(
      'Usage: npx tsx scripts/ingest.ts <topic|arxiv_id> [maxResults]\n  Example topic: "attention is all you need"\n  Example id: 1707.06347  (resolved via Semantic Scholar)'
    );
    process.exit(1);
  }

  console.log(`Fetching up to ${maxResults} papers for: "${topic}"`);

  await ensureCollection();

  const trimmed = topic.trim();
  const looksLikeArxivId = /^\d{4}\.\d{5}/.test(trimmed);

  let papers;
  if (looksLikeArxivId) {
    console.log("Treating input as ArXiv id; resolving via Semantic Scholar...");
    const one = await fetchPaperByArxivId(trimmed);
    if (!one) {
      console.log("No paper found for that ArXiv id in Semantic Scholar.");
      return;
    }
    papers = mergePapersForIngest([one]);
  } else {
    const s2 = await bulkSearchPapers(trimmed, maxResults);
    papers = mergePapersForIngest(s2).slice(0, maxResults);
  }

  console.log(`Fetched ${papers.length} papers from Semantic Scholar`);

  if (papers.length === 0) {
    console.log("No papers found.");
    return;
  }

  console.log("Generating embeddings...");
  const texts = papers.map((p) => `${p.title} ${p.abstract}`);
  const embeddings = await generateEmbeddings(texts);

  console.log("Upserting into Qdrant...");
  const papersWithEmbeddings = papers.map((paper, i) => ({
    paper,
    embedding: embeddings[i],
  }));
  await upsertPapers(papersWithEmbeddings);

  console.log(`Done. ${papers.length} papers indexed.`);
}

main().catch((err) => {
  console.error("Ingestion failed:", err);
  process.exit(1);
});
