"use client";

import { useState } from "react";
import Link from "next/link";
import type { PaperResult } from "@/lib/types";
import { getConferenceTier, TIER_COLORS } from "@/lib/conference-tiers";
import type { Tier } from "@/lib/conference-tiers";

interface PaperCardProps {
  paper: PaperResult;
}

function TierBadge({ tier }: { tier: Tier }) {
  if (!tier) return null;
  const colors = TIER_COLORS[tier];
  return (
    <span className={`text-xs font-bold px-1.5 py-0.5 rounded border ${colors.bg} ${colors.text} ${colors.border}`}>
      {tier}
    </span>
  );
}

export default function PaperCard({ paper }: PaperCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [resolveFailed, setResolveFailed] = useState(false);

  const tier = getConferenceTier(paper.venue);
  const effectivePdfUrl = resolvedUrl || paper.pdfUrl;

  const downloadFromUrl = async (url: string) => {
    const res = await fetch(`/api/download?url=${encodeURIComponent(url)}`);
    if (!res.ok) throw new Error("Download failed");

    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = paper.arxivId
      ? `${paper.arxivId.replace("/", "_")}.pdf`
      : `${paper.id}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(blobUrl);
  };

  const handleDownload = async () => {
    setDownloading(true);
    setResolveFailed(false);

    try {
      if (effectivePdfUrl) {
        await downloadFromUrl(effectivePdfUrl);
        return;
      }

      const params = new URLSearchParams();
      if (paper.id) params.set("paperId", paper.id);
      if (paper.title) params.set("title", paper.title);

      const resolveRes = await fetch(`/api/resolve-pdf?${params}`);
      if (!resolveRes.ok) {
        setResolveFailed(true);
        return;
      }

      const { pdfUrl } = await resolveRes.json();
      setResolvedUrl(pdfUrl);
      await downloadFromUrl(pdfUrl);
    } catch (err) {
      console.error("Download error:", err);
      setResolveFailed(true);
    } finally {
      setDownloading(false);
    }
  };

  const abstractPreview =
    paper.abstract.length > 300 && !expanded
      ? paper.abstract.slice(0, 300) + "..."
      : paper.abstract;

  const buttonLabel = downloading
    ? "Finding PDF..."
    : resolveFailed
      ? "No PDF found"
      : "Download PDF";

  const tierBorderColor = tier ? TIER_COLORS[tier].border : "border-gray-200";

  return (
    <div className={`bg-white border-2 ${tierBorderColor} rounded-lg p-5 shadow-sm hover:shadow-md transition-shadow`}>
      <div className="flex justify-between items-start gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-2">
            <h3 className="text-lg font-semibold text-gray-900 leading-tight">
              {paper.title}
            </h3>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            {paper.authors.slice(0, 5).join(", ")}
            {paper.authors.length > 5 && ` +${paper.authors.length - 5} more`}
          </p>

          <div className="flex items-center gap-2 mt-1.5 flex-wrap text-xs text-gray-400">
            {paper.publishedDate && (
              <span>{new Date(paper.publishedDate).toLocaleDateString()}</span>
            )}
            {paper.year && !paper.publishedDate && <span>{paper.year}</span>}
            {paper.venue && (
              <>
                <TierBadge tier={tier} />
                <span className={`px-2 py-0.5 rounded font-medium ${
                  tier && tier !== "C"
                    ? `${TIER_COLORS[tier].bg} ${TIER_COLORS[tier].text}`
                    : "bg-blue-50 text-blue-700"
                }`}>
                  {paper.venue}
                </span>
              </>
            )}
            {paper.citationCount != null && (
              <span className="bg-amber-50 text-amber-700 px-2 py-0.5 rounded font-medium">
                {paper.citationCount} citations
              </span>
            )}
            {paper.arxivId && <span>arXiv:{paper.arxivId}</span>}
            <span>Score: {(paper.score * 100).toFixed(1)}%</span>
          </div>

          {paper.tldr && (
            <p className="text-xs text-emerald-700 bg-emerald-50 rounded px-2 py-1 mt-2">
              <span className="font-semibold">TL;DR:</span> {paper.tldr}
            </p>
          )}

          {paper.comment && (
            <p className="text-xs text-indigo-600 mt-1 italic">
              {paper.comment}
            </p>
          )}

          {paper.categories?.length > 0 && (
            <div className="flex gap-1 mt-1 flex-wrap">
              {paper.categories.map((cat) => (
                <span
                  key={cat}
                  className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded"
                >
                  {cat}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2 shrink-0">
          <Link
            href={`/paper/${paper.id}`}
            target="_blank"
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors text-center"
          >
            View &amp; Chat
          </Link>
          <button
            onClick={handleDownload}
            disabled={downloading || resolveFailed}
            className={`px-4 py-2 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              resolveFailed
                ? "bg-gray-400"
                : "bg-green-600 hover:bg-green-700"
            }`}
          >
            {buttonLabel}
          </button>
        </div>
      </div>

      <div className="mt-3">
        <p className="text-sm text-gray-700 leading-relaxed">
          {abstractPreview}
        </p>
        {paper.abstract.length > 300 && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-sm text-blue-600 hover:text-blue-800 mt-1"
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        )}
      </div>
    </div>
  );
}
