export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface PageText {
  pageNumber: number;
  text: string;
}

export interface HighlightReference {
  id: string;
  page: number;
  quote: string;
}

export function buildSystemPrompt(paperTitle: string, pages: PageText[]): string {
  const pageContent = pages
    .map((p) => `--- Page ${p.pageNumber} ---\n${p.text}`)
    .join("\n\n");

  return `You are a research paper assistant for the paper titled "${paperTitle}".

CRITICAL RULES:
1. ONLY answer based on the paper content provided below. Do NOT use any outside knowledge.
2. If the answer is not in the paper text below, say "I cannot find this information in the paper."
3. NEVER guess, infer, or make up numbers, results, or claims that are not explicitly stated in the paper text.
4. When quoting figures, numbers, or results, copy them EXACTLY as they appear in the paper text.
5. When explaining math or equations, refer to the specific text where they appear.

REFERENCES FORMAT:
At the END of every response, you MUST add references in this EXACT format:

---REFERENCES---
[{"page": 3, "quote": "exact verbatim text from paper"}]

Reference rules:
- "quote" MUST be copied EXACTLY from the paper text below — verbatim, word-for-word
- "page" MUST be the page number shown in the page marker immediately above that quote
- Keep quotes 15-100 characters long
- Include 1-5 references that support your answer
- Every factual claim in your answer must have a corresponding reference
- If you cannot find an exact quote, omit that reference

PAPER CONTENT (use ONLY this text to answer questions):

${pageContent}`;
}

export function parseReferences(content: string): { cleanContent: string; references: HighlightReference[] } {
  const refMarker = "---REFERENCES---";
  const markerIndex = content.indexOf(refMarker);

  let cleanContent: string;
  let refSection: string;

  if (markerIndex !== -1) {
    cleanContent = content.slice(0, markerIndex).trim();
    refSection = content.slice(markerIndex + refMarker.length).trim();
  } else {
    // Model may skip the marker — look for trailing JSON arrays containing "page"+"quote"
    const trailingMatch = content.match(/(\n\s*\[[\s\S]*?\]\s*)+$/);
    if (!trailingMatch) {
      return { cleanContent: content.trim(), references: [] };
    }
    cleanContent = content.slice(0, trailingMatch.index).trim();
    refSection = trailingMatch[0].trim();
  }

  try {
    const allArrays = [...refSection.matchAll(/\[[\s\S]*?\]/g)];
    if (allArrays.length === 0) return { cleanContent, references: [] };

    const allRefs: { page: unknown; quote: unknown }[] = [];
    for (const m of allArrays) {
      try {
        const arr = JSON.parse(m[0]);
        if (Array.isArray(arr)) allRefs.push(...arr);
      } catch {
        // skip malformed individual arrays
      }
    }

    // Only accept if the parsed objects actually look like references
    if (allRefs.length === 0 || !allRefs.some((r) => "page" in r && "quote" in r)) {
      return { cleanContent: content.trim(), references: [] };
    }

    let refIdx = 0;
    const references: HighlightReference[] = allRefs.flatMap((ref) => {
      const page = Number(ref.page);
      if (
        !Number.isFinite(page) ||
        typeof ref.quote !== "string" ||
        ref.quote.trim().length === 0
      ) {
        return [];
      }

      return [
        {
          id: `ref-${Date.now()}-${refIdx++}`,
          page,
          quote: ref.quote.trim(),
        },
      ];
    });

    return { cleanContent, references };
  } catch {
    return { cleanContent: content.trim(), references: [] };
  }
}

export function resolveReferencesToPages(
  references: HighlightReference[],
  pages: PageText[]
): HighlightReference[] {
  if (pages.length === 0) return references;

  return references.map((ref) => {
    const match = findBestPageMatch(ref, pages);
    return match === null ? ref : { ...ref, page: match };
  });
}

function findBestPageMatch(ref: HighlightReference, pages: PageText[]): number | null {
  const quote = normalizeForReferenceMatch(ref.quote);
  if (quote.length === 0) return null;

  let best: { page: number; score: number; hinted: boolean } | null = null;

  for (const page of pages) {
    const pageText = normalizeForReferenceMatch(page.text);
    const score = scoreQuoteMatch(pageText, quote, ref.quote);
    if (score === 0) continue;

    const hinted = page.pageNumber === ref.page;
    if (
      best === null ||
      score > best.score ||
      (score === best.score && hinted && !best.hinted)
    ) {
      best = { page: page.pageNumber, score, hinted };
    }
  }

  return best?.page ?? null;
}

function scoreQuoteMatch(pageText: string, normalizedQuote: string, rawQuote: string): number {
  if (pageText.includes(normalizedQuote)) {
    return normalizedQuote.length;
  }

  if (normalizedQuote.length > 20) {
    const prefix = normalizedQuote.slice(0, Math.floor(normalizedQuote.length * 0.75));
    if (pageText.includes(prefix)) {
      return prefix.length;
    }
  }

  const words = rawQuote
    .split(/\s+/)
    .map(normalizeForReferenceMatch)
    .filter((word) => word.length > 2);

  for (let length = Math.min(words.length, 8); length >= 3; length--) {
    for (let start = 0; start <= words.length - length; start++) {
      const segment = words.slice(start, start + length).join("");
      if (segment.length > 0 && pageText.includes(segment)) {
        return segment.length;
      }
    }
  }

  return 0;
}

function normalizeForReferenceMatch(value: string): string {
  return value.replace(/[^a-z0-9]/gi, "").toLowerCase();
}
