"use client";

import { use } from "react";
import Link from "next/link";
import useSWR from "swr";
import { Walkthrough, type HistoryRow } from "@/components/sentiment/walkthrough";
import { Skeleton } from "@/components/ui/skeleton";
import type { Report } from "@/lib/sentiment/types";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";

export default function SentimentTab({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = use(params);
  const { data, error, isLoading } = useSWR<{ report: Report | null; history: HistoryRow[] }>(
    `/api/companies/${symbol}/sentiment`,
    fetcher
  );
  const tool = (
    <Link href={`/sentiment?symbol=${symbol}`} className="text-sm text-primary hover:underline">
      Open in the Sentiment tool
    </Link>
  );

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (error) return <p className="text-red-500">{extractErrorMessage(error, "Failed to load the sentiment report")}</p>;
  if (!data?.report) {
    return (
      <div className="rounded-lg border bg-card p-6">
        <h2 className="mb-2 text-lg font-semibold">No sentiment report for {decodeURIComponent(symbol)} yet.</h2>
        {tool}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="text-right">{tool}</div>
      <Walkthrough report={data.report} history={data.history} />
    </div>
  );
}
