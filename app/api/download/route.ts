import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url");

  const allowed = ["arxiv.org", "semanticscholar.org", "aclanthology.org", "openreview.net"];
  if (!url || !allowed.some((domain) => url.includes(domain))) {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  }

  const res = await fetch(url);
  if (!res.ok) {
    return NextResponse.json(
      { error: `Failed to fetch PDF: ${res.status}` },
      { status: 502 }
    );
  }

  const contentType = res.headers.get("content-type") || "application/pdf";
  const blob = await res.blob();

  return new NextResponse(blob.stream(), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="paper.pdf"`,
    },
  });
}
