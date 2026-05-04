import dotenv from "dotenv";
dotenv.config();

import { mergePapersForIngest } from "../lib/merge-search-papers";
import { generateEmbeddings } from "../lib/embeddings";
import { upsertPapers, ensureCollection, getExistingIds } from "../lib/qdrant";
import { bulkSearchPapers } from "../lib/semantic-scholar";

const EMBED_BATCH = 500;

async function main() {
  const query = process.argv[2];
  const total = parseInt(process.argv[3] || "1000", 10);

  if (!query) {
    console.error("Usage: npx tsx scripts/batch-ingest-s2.ts <query> [totalPapers]");
    console.error("\nExamples:");
    console.error('  npx tsx scripts/batch-ingest-s2.ts "large language models" 5000');
    console.error('  npx tsx scripts/batch-ingest-s2.ts "Proximal Policy Optimization" 100');
    console.error(
      "\nFetches papers from Semantic Scholar (bulk search). Canonical Qdrant id uses\n" +
        "ArXiv id when Semantic Scholar lists one, so the same preprint always maps to one point."
    );
    process.exit(1);
  }

  console.log(`Fetching up to ${total} papers from Semantic Scholar for: "${query}"`);

  await ensureCollection();

  const s2Papers = await bulkSearchPapers(query, total);

  console.log(`Semantic Scholar: ${s2Papers.length} papers`);

  const candidates = mergePapersForIngest(s2Papers).slice(0, total);

  for (const p of candidates.slice(0, Math.min(5, candidates.length))) {
    console.log(`  • [${p.id}] ${p.title.slice(0, 80)}${p.title.length > 80 ? "…" : ""}`);
  }
  if (candidates.length > 5) {
    console.log(`  … and ${candidates.length - 5} more`);
  }

  if (candidates.length === 0) {
    console.log("No papers to index.");
    return;
  }

  const existingIds = await getExistingIds(candidates.map((p) => p.id));
  const newPapers = candidates.filter((p) => !existingIds.has(p.id));
  console.log(`${newPapers.length} new, ${candidates.length - newPapers.length} already indexed (by Qdrant point id)`);

  if (newPapers.length === 0) {
    console.log(
      "All merged candidates already exist under their canonical ids (often ArXiv id)."
    );
    return;
  }

  let indexed = 0;
  for (let i = 0; i < newPapers.length; i += EMBED_BATCH) {
    const chunk = newPapers.slice(i, i + EMBED_BATCH);
    const texts = chunk.map((p) => `${p.title} ${p.abstract}`);

    console.log(`Embedding batch ${Math.floor(i / EMBED_BATCH) + 1}/${Math.ceil(newPapers.length / EMBED_BATCH)}...`);
    const embeddings = await generateEmbeddings(texts);

    await upsertPapers(chunk.map((paper, j) => ({ paper, embedding: embeddings[j] })));
    indexed += chunk.length;
    console.log(`  ${indexed}/${newPapers.length} indexed`);
  }

  console.log(`\nDone. ${indexed} new papers indexed.`);
}

main().catch((err) => {
  console.error("Ingestion failed:", err);
  process.exit(1);
});
