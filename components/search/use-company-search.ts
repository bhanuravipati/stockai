"use client";

import { useEffect, useState } from "react";

export type SearchResult = {
  symbol: string;
  name: string;
  exchange: "NSE" | "BSE" | "BOTH";
  sector: string | null;
  logoUrl: string | null;
};

export function useCompanySearch(query: string) {
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 1) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    // Only the newest search may answer: an earlier, slower one is dropped.
    const stop = new AbortController();
    const timeout = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, { signal: stop.signal });
        const data = await res.json();
        setResults(data.results ?? []);
      } catch {
        if (!stop.signal.aborted) setResults([]);
      } finally {
        if (!stop.signal.aborted) setLoading(false);
      }
    }, 80);
    return () => {
      clearTimeout(timeout);
      stop.abort();
    };
  }, [query]);

  return { results, loading };
}
