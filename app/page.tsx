"use client";

import { useState } from "react";
import SearchBar from "@/components/SearchBar";
import PaperList from "@/components/PaperList";
import type { PaperResult } from "@/lib/types";

export default function Home() {
  const [papers, setPapers] = useState<PaperResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSearch = async (query: string) => {
    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, maxResults: 20 }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Search failed");
      }

      const data = await res.json();
      setPapers(data.papers);
      setHasSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="flex-1 bg-gray-50">
      <div className="max-w-5xl mx-auto px-4 py-12">
        <div className="text-center mb-10">
          <h1 className="text-4xl font-bold text-gray-900 mb-2">
            Research God
          </h1>
          <p className="text-gray-500 text-lg">
            Semantic search over papers (Semantic Scholar) powered by Qdrant
          </p>
        </div>

        <SearchBar onSearch={handleSearch} isLoading={isLoading} />

        {error && (
          <div className="mt-6 text-center text-red-600 bg-red-50 border border-red-200 rounded-lg p-4 max-w-2xl mx-auto">
            {error}
          </div>
        )}

        <div className="mt-8">
          <PaperList papers={papers} hasSearched={hasSearched} />
        </div>
      </div>
    </main>
  );
}
