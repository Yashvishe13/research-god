const BASE_URL = "https://api.semanticscholar.org/graph/v1";

const SEARCH_FIELDS = [
  "title",
  "abstract",
  "authors",
  "venue",
  "year",
  "citationCount",
  "url",
  "externalIds",
  "tldr",
  "openAccessPdf",
  "publicationDate",
  "s2FieldsOfStudy",
].join(",");

const BULK_FIELDS = [
  "title",
  "abstract",
  "authors",
  "venue",
  "year",
  "citationCount",
  "url",
  "externalIds",
  "openAccessPdf",
  "publicationDate",
  "s2FieldsOfStudy",
].join(",");

export interface S2Paper {
  id: string;
  title: string;
  abstract: string;
  authors: string[];
  venue: string;
  year: number | null;
  citationCount: number;
  url: string;
  pdfUrl: string;
  publicationDate: string;
  tldr: string;
  fieldsOfStudy: string[];
  arxivId: string;
}

interface S2RawPaper {
  paperId: string;
  title: string;
  abstract: string | null;
  authors: { name: string }[];
  venue: string | null;
  year: number | null;
  citationCount: number;
  url: string;
  externalIds: { ArXiv?: string; DOI?: string } | null;
  tldr: { text: string } | null;
  openAccessPdf: { url: string } | null;
  publicationDate: string | null;
  s2FieldsOfStudy: { category: string }[] | null;
}

function mapPaper(raw: S2RawPaper): S2Paper | null {
  if (!raw.title || !raw.abstract) return null;

  return {
    id: raw.paperId,
    title: raw.title,
    abstract: raw.abstract,
    authors: raw.authors?.map((a) => a.name) ?? [],
    venue: raw.venue ?? "",
    year: raw.year,
    citationCount: raw.citationCount ?? 0,
    url: raw.url ?? "",
    pdfUrl: raw.openAccessPdf?.url
      || (raw.externalIds?.ArXiv ? `https://arxiv.org/pdf/${raw.externalIds.ArXiv}` : ""),
    publicationDate: raw.publicationDate ?? "",
    tldr: raw.tldr?.text ?? "",
    fieldsOfStudy: raw.s2FieldsOfStudy?.map((f) => f.category) ?? [],
    arxivId: raw.externalIds?.ArXiv ?? "",
  };
}

export interface SearchOptions {
  query: string;
  limit?: number;
  offset?: number;
  year?: string;
  venue?: string;
  fieldsOfStudy?: string;
  minCitationCount?: number;
}

export interface SearchResult {
  papers: S2Paper[];
  total: number;
  offset: number;
  next: number | null;
}

export async function searchPapers(opts: SearchOptions): Promise<SearchResult> {
  const params = new URLSearchParams({
    query: opts.query,
    fields: SEARCH_FIELDS,
    limit: String(opts.limit ?? 100),
    offset: String(opts.offset ?? 0),
  });

  if (opts.year) params.set("year", opts.year);
  if (opts.venue) params.set("venue", opts.venue);
  if (opts.fieldsOfStudy) params.set("fieldsOfStudy", opts.fieldsOfStudy);
  if (opts.minCitationCount) params.set("minCitationCount", String(opts.minCitationCount));

  const res = await fetch(`${BASE_URL}/paper/search?${params}`, {
    headers: { "Accept": "application/json" },
  });

  if (res.status === 429) {
    throw new Error("S2 rate limit hit");
  }
  if (!res.ok) {
    throw new Error(`Semantic Scholar API error: ${res.status} ${await res.text()}`);
  }

  const data = await res.json();

  const papers = (data.data ?? [])
    .map((raw: S2RawPaper) => mapPaper(raw))
    .filter((p: S2Paper | null): p is S2Paper => p !== null);

  return {
    papers,
    total: data.total ?? 0,
    offset: data.offset ?? 0,
    next: data.next ?? null,
  };
}

export async function bulkSearchPapers(
  query: string,
  maxPapers: number = 1000
): Promise<S2Paper[]> {
  const allPapers: S2Paper[] = [];
  let token: string | undefined;

  while (allPapers.length < maxPapers) {
    const params = new URLSearchParams({
      query,
      fields: BULK_FIELDS,
    });
    if (token) params.set("token", token);

    const res = await fetch(`${BASE_URL}/paper/search/bulk?${params}`, {
      headers: { "Accept": "application/json" },
    });

    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 1000));
      continue;
    }
    if (!res.ok) {
      throw new Error(`S2 bulk error: ${res.status}`);
    }

    const data = await res.json();
    const papers = (data.data ?? [])
      .map((raw: S2RawPaper) => mapPaper(raw))
      .filter((p: S2Paper | null): p is S2Paper => p !== null);

    allPapers.push(...papers);

    token = data.token;
    if (!token || papers.length === 0) break;
  }

  return allPapers.slice(0, maxPapers);
}

/** Resolve a paper by new-format arXiv id (e.g. 1707.06347) for citation metadata. */
export async function fetchPaperByArxivId(
  arxivId: string
): Promise<S2Paper | null> {
  const base = arxivId.replace(/^arxiv:/i, "").split("v")[0].trim();
  if (!/^\d{4}\.\d{5}$/.test(base)) return null;

  const candidates = [`ARXIV:${base}`, `ArXiv:${base}`];
  for (const key of candidates) {
    const url = `${BASE_URL}/paper/${encodeURIComponent(key)}?fields=${SEARCH_FIELDS}`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (res.status === 404) continue;
    if (res.status === 429) return null;
    if (!res.ok) return null;
    const raw = (await res.json()) as S2RawPaper;
    const paper = mapPaper(raw);
    if (paper) return paper;
  }
  return null;
}
