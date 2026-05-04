import { NextRequest, NextResponse } from "next/server";

const S2_BASE = "https://api.semanticscholar.org/graph/v1";

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function titlesMatch(a: string, b: string): boolean {
  return normalize(a) === normalize(b);
}

export async function GET(req: NextRequest) {
  const paperId = req.nextUrl.searchParams.get("paperId");
  const title = req.nextUrl.searchParams.get("title");

  if (!paperId && !title) {
    return NextResponse.json({ error: "paperId or title required" }, { status: 400 });
  }

  let pdfUrl = "";

  if (paperId) {
    pdfUrl = await resolveByS2Id(paperId);
  }

  if (!pdfUrl && title) {
    pdfUrl = await resolveByS2Title(title);
  }

  if (!pdfUrl) {
    return NextResponse.json({ error: "No PDF found" }, { status: 404 });
  }

  return NextResponse.json({ pdfUrl });
}

async function resolveByS2Id(paperId: string): Promise<string> {
  try {
    const res = await fetch(
      `${S2_BASE}/paper/${encodeURIComponent(paperId)}?fields=openAccessPdf,externalIds`,
      { headers: { Accept: "application/json" } }
    );
    if (!res.ok) return "";

    const data = await res.json();
    if (data.openAccessPdf?.url) return data.openAccessPdf.url;
    if (data.externalIds?.ArXiv) return `https://arxiv.org/pdf/${data.externalIds.ArXiv}`;
  } catch {
    // fall through
  }
  return "";
}

async function resolveByS2Title(title: string): Promise<string> {
  try {
    const params = new URLSearchParams({
      query: title,
      fields: "title,openAccessPdf,externalIds",
      limit: "5",
    });

    const res = await fetch(`${S2_BASE}/paper/search?${params}`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return "";

    const data = await res.json();
    for (const paper of data.data ?? []) {
      if (!paper.title || !titlesMatch(paper.title, title)) continue;
      if (paper.openAccessPdf?.url) return paper.openAccessPdf.url;
      if (paper.externalIds?.ArXiv) return `https://arxiv.org/pdf/${paper.externalIds.ArXiv}`;
    }
  } catch {
    // fall through
  }
  return "";
}
