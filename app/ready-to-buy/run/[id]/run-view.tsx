"use client";

import Link from "next/link";
import useSWR from "swr";
import { AlertTriangleIcon, ArrowLeftIcon, RefreshCwIcon } from "lucide-react";
import { extractErrorMessage, fetcher, FetchError } from "@/lib/swr-fetcher";
import { AskDocuments } from "@/components/picks/ask-documents";
import { RunProgress, type RunViewWithCards } from "@/components/picks/run-progress";
import { Winners } from "@/components/picks/winners";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function RunView({ runId }: { runId: string }) {
  const { data, error, isLoading, isValidating, mutate } = useSWR<RunViewWithCards>(
    `/api/picks/run/${encodeURIComponent(runId)}`,
    fetcher,
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
      refreshInterval: (latest) =>
        latest?.status === "running" ? (latest.sample ? 1000 : 1500) : 0,
    }
  );

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 md:px-6">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (error instanceof FetchError && error.status === 404) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-10 md:px-6">
        <div className="space-y-2 rounded-lg border bg-card p-6">
          <h1 className="text-lg font-semibold">Run not found</h1>
          <p className="text-sm text-muted-foreground">
            {extractErrorMessage(
              error,
              "The server no longer has this run in memory. It may have restarted since the run began."
            )}
          </p>
          <div className="pt-2">
            <Link href="/ready-to-buy" className={buttonVariants({ variant: "outline", size: "sm" })}>
              <ArrowLeftIcon />
              Back to Ready to Buy
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-10 md:px-6">
        <div role="alert" className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-6">
          <div className="flex items-center gap-2 text-sm font-medium text-destructive">
            <AlertTriangleIcon className="size-4 shrink-0" aria-hidden="true" />
            Could not load this run
          </div>
          <p className="text-sm text-muted-foreground">
            {extractErrorMessage(error, "Something went wrong while fetching the run status.")}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button size="sm" variant="outline" onClick={() => mutate()} disabled={isValidating}>
              <RefreshCwIcon className={isValidating ? "animate-spin" : ""} />
              Try again
            </Button>
            <Link href="/ready-to-buy" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              <ArrowLeftIcon />
              Back to Ready to Buy
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const progress = (embedded: boolean) => <RunProgress view={data} embedded={embedded} onChanged={() => void mutate()} />;
  const unfinished = data.companies.filter((c) => c.state !== "done").length;

  if (data.status !== "running" && data.cards?.length) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 md:px-6">
        <Winners runId={runId} cards={data.cards} funnel={data.funnel} />
        <AskDocuments runId={runId} />
        <details className="rounded-lg border bg-card px-4 py-3" open={unfinished > 0}>
          <summary className="cursor-pointer text-sm font-medium">
            How this run was done
            {unfinished > 0 && ` (${unfinished} of ${data.companies.length} not finished)`}
          </summary>
          <div className="pt-4">{progress(true)}</div>
        </details>
        <footer className="border-t pt-4 text-xs text-muted-foreground">
          Research to help you decide, not investment advice. Not from a SEBI-registered adviser.
        </footer>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-8 md:px-6">
      {data.cards === null && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          The results could not be read. Is the database running?
          <Button size="sm" variant="outline" onClick={() => mutate()} disabled={isValidating}>Try again</Button>
        </div>
      )}
      {progress(false)}
    </div>
  );
}
