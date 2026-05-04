"use client";

import { useState, useMemo } from "react";
import type { PaperResult } from "@/lib/types";
import PaperCard from "./PaperCard";
import { getConferenceTier, TIER_WEIGHT } from "@/lib/conference-tiers";

type SortBy = "top-venues" | "relevance" | "citations" | "date";

interface PaperListProps {
  papers: PaperResult[];
  hasSearched: boolean;
}

function tierScore(venue: string): number {
  const tier = getConferenceTier(venue);
  return tier ? TIER_WEIGHT[tier] : 0;
}

export default function PaperList({ papers, hasSearched }: PaperListProps) {
  const [sortBy, setSortBy] = useState<SortBy>("top-venues");

  const sorted = useMemo(() => {
    const list = [...papers];
    switch (sortBy) {
      case "top-venues":
        return list.sort((a, b) => {
          const tierDiff = tierScore(b.venue) - tierScore(a.venue);
          if (tierDiff !== 0) return tierDiff;
          return b.score - a.score;
        });
      case "citations":
        return list.sort((a, b) => (b.citationCount ?? 0) - (a.citationCount ?? 0));
      case "date":
        return list.sort((a, b) => {
          const da = a.publishedDate || String(a.year ?? "");
          const db = b.publishedDate || String(b.year ?? "");
          return db.localeCompare(da);
        });
      default:
        return list.sort((a, b) => b.score - a.score);
    }
  }, [papers, sortBy]);

  if (!hasSearched) return null;

  if (papers.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500">
        No papers found. Try a different search term.
      </div>
    );
  }

  return (
    <div className="space-y-4 w-full max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">
          {papers.length} result{papers.length !== 1 && "s"} found
        </p>
        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-1.5 text-xs text-gray-400">
            <span className="font-medium text-red-600 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded">A*</span>
            <span className="font-medium text-orange-600 bg-orange-50 border border-orange-200 px-1.5 py-0.5 rounded">A</span>
            <span className="font-medium text-yellow-600 bg-yellow-50 border border-yellow-200 px-1.5 py-0.5 rounded">B</span>
            <span className="font-medium text-gray-500 bg-gray-50 border border-gray-200 px-1.5 py-0.5 rounded">C</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500">Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="top-venues">Top Venues</option>
              <option value="relevance">Relevance</option>
              <option value="citations">Citations</option>
              <option value="date">Newest first</option>
            </select>
          </div>
        </div>
      </div>
      {sorted.map((paper) => (
        <PaperCard key={paper.id} paper={paper} />
      ))}
    </div>
  );
}
