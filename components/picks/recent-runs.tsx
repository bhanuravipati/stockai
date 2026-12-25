"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { ArrowRightIcon } from "lucide-react";
import type { RecentRun } from "@/lib/picks/recent";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { VerdictBadge } from "./verdict-parts";

const FIRST = 3;
const started = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

function RunRow({ run }: { run: RecentRun }) {
  const href = `/ready-to-buy/run/${encodeURIComponent(run.id)}`;
  const when = started.format(new Date(run.startedAt));
  const count = run.companies.length;
  return (
    <li className="grid gap-x-8 gap-y-3 rounded-lg border bg-card p-4 md:grid-cols-[15rem_minmax(0,1fr)]">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 md:grid-cols-1 md:content-start">
        <div className="min-w-0 space-y-1">
          <h3 className="text-sm font-semibold">{when}</h3>
          {run.status !== "done" && (
            <p className="text-xs font-medium">{run.status === "running" ? "Running now" : "Stopped before the end"}</p>
          )}
          <p className="text-xs break-words text-muted-foreground">
            {count} {count === 1 ? "company" : "companies"}
            {run.industries.length > 0 && ` · ${run.industries.join(", ")}`}
          </p>
        </div>
        <Link href={href} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "md:justify-self-start")}>
          Open run<span className="sr-only"> of {when}</span>
          <ArrowRightIcon />
        </Link>
      </div>
      {/* One column, so best first reads straight down. The rows share its columns, so verdicts and scores line up. */}
      <ol className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3 divide-y border-t md:border-t-0 md:border-l md:pl-8">
        {run.companies.map(({ symbol, name, result }) => (
          <li key={symbol} className="col-span-full grid grid-cols-subgrid items-center py-2 text-sm">
            {result ? (
              <>
                <Link href={`${href}/${encodeURIComponent(symbol)}`} className="min-w-0 break-words underline-offset-4 hover:underline">{name}</Link>
                <span className="flex md:min-w-18"><VerdictBadge verdict={result.verdict} /></span>
                <span className="min-w-7 text-right font-semibold tabular-nums">{result.total ?? "—"}</span>
              </>
            ) : (
              <>
                <span className="min-w-0 break-words text-muted-foreground">{name}</span>
                <span className="col-span-2 text-right text-xs text-muted-foreground">{run.status === "running" ? "In progress" : "No report"}</span>
              </>
            )}
          </li>
        ))}
      </ol>
    </li>
  );
}

/** Research already done, with a way into every report. Sample runs hold no research, so they are not listed. */
export function RecentRuns() {
  const [all, setAll] = useState(false);
  const { data, error, isLoading, isValidating, mutate } = useSWR<{ runs: RecentRun[] }>("/api/picks/run", fetcher, {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });
  const runs = data?.runs ?? [];

  return (
    <section aria-labelledby="recent-runs" className="space-y-3">
      <div className="space-y-0.5">
        <h2 id="recent-runs" className="text-lg font-semibold">Recent runs</h2>
        <p className="text-xs text-muted-foreground">Scores out of 100, for holding 1–5 years at medium risk.</p>
      </div>
      {isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          {extractErrorMessage(error, "Earlier runs could not be read.")}
          <Button size="sm" variant="outline" onClick={() => mutate()} disabled={isValidating}>Try again</Button>
        </div>
      ) : runs.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">No research runs yet. Results will be listed here.</p>
      ) : (
        <>
          <ul className="space-y-3">{(all ? runs : runs.slice(0, FIRST)).map((run) => <RunRow key={run.id} run={run} />)}</ul>
          {runs.length > FIRST && (
            <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${runs.length} runs`}</Button>
          )}
        </>
      )}
    </section>
  );
}
