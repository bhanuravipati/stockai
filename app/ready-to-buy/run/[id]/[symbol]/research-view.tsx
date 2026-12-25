"use client";

import Link from "next/link";
import useSWR from "swr";
import { AlertTriangleIcon, ArrowLeftIcon, RefreshCwIcon } from "lucide-react";
import type { CompanyResearchView } from "@/lib/picks/disk";
import { extractErrorMessage, fetcher, FetchError } from "@/lib/swr-fetcher";
import { CompanyReport } from "@/components/picks/company-report";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function ResearchView({ runId, symbol }: { runId: string; symbol: string }) {
  const { data, error, isLoading, isValidating, mutate } = useSWR<CompanyResearchView>(
    `/api/picks/run/${encodeURIComponent(runId)}/${encodeURIComponent(symbol)}`,
    fetcher,
    { revalidateOnFocus: false, shouldRetryOnError: false }
  );

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 md:px-6">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-24 w-full" />
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (error instanceof FetchError && error.status === 404) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-10 md:px-6">
        <div className="space-y-2 rounded-lg border bg-card p-6">
          <h1 className="text-lg font-semibold">Research report not found</h1>
          <p className="text-sm text-muted-foreground">
            {extractErrorMessage(
              error,
              "No saved research report was found for this company in this run."
            )}
          </p>
          <div className="pt-2">
            <Link
              href={`/ready-to-buy/run/${encodeURIComponent(runId)}`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <ArrowLeftIcon />
              Back to run
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-10 md:px-6">
        <div
          role="alert"
          className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-6"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-destructive">
            <AlertTriangleIcon className="size-4 shrink-0" aria-hidden="true" />
            Could not load this research report
          </div>
          <p className="text-sm text-muted-foreground">
            {extractErrorMessage(error, "Something went wrong while loading the report.")}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button size="sm" variant="outline" onClick={() => mutate()} disabled={isValidating}>
              <RefreshCwIcon className={isValidating ? "animate-spin" : ""} />
              Try again
            </Button>
            <Link
              href={`/ready-to-buy/run/${encodeURIComponent(runId)}`}
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              <ArrowLeftIcon />
              Back to run
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <CompanyReport runId={runId} data={data} />;
}
