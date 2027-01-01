"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { format } from "date-fns";
import { CompanyPicker } from "@/components/sentiment/company-picker";
import { Dial } from "@/components/sentiment/dial";
import { StepList, STEP_LABEL } from "@/components/sentiment/step-list";
import { Walkthrough, type HistoryRow } from "@/components/sentiment/walkthrough";
import { Button } from "@/components/ui/button";
import { TiltCard } from "@/components/visual/tilt-card";
import { Skeleton } from "@/components/ui/skeleton";
import { STEP_IDS } from "@/lib/sentiment/progress";
import type { Job } from "@/lib/sentiment/jobs";
import type { Report, Verdict } from "@/lib/sentiment/types";
import { DISCLAIMER, signed, toneText, VERDICT_LABEL, VERDICT_SIGN } from "@/lib/sentiment/view";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";

interface RunStatus {
  canRun: boolean;
  job: Job | null;
}

export function SentimentView() {
  const router = useRouter();
  const symbol = useSearchParams().get("symbol")?.toUpperCase() ?? null;
  const pick = (next: string) => router.replace(`/sentiment?symbol=${encodeURIComponent(next)}`, { scroll: false });

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 md:px-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Sentiment</h1>
        <p className="text-sm text-muted-foreground">See why a stock looks strong or weak, with the sources.</p>
      </header>
      <CompanyPicker onPick={pick} />
      {symbol ? <Analysis key={symbol} symbol={symbol} /> : <Recent />}
    </div>
  );
}

function Recent() {
  const { data, error, isLoading } = useSWR<{
    items: { symbol: string; name: string; verdict: Verdict; score: number | null; createdAt: string }[];
  }>("/api/sentiment/recent", fetcher);

  if (isLoading) return <Skeleton className="h-40 w-full" />;
  if (error) return <p className="text-red-500">{extractErrorMessage(error, "Failed to load recent analyses")}</p>;
  if (!data?.items.length) return <p className="text-sm text-muted-foreground">No analyses yet. Choose a company to start.</p>;

  return (
    <section>
      <h2 className="mb-3 font-semibold">Recent analyses</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.items.map((item) => (
          <li key={item.symbol}>
            <TiltCard className="depth h-full rounded-2xl">
            <Link
              href={`/sentiment?symbol=${encodeURIComponent(item.symbol)}`}
              className="glass flex h-full items-center gap-4 rounded-2xl border p-4 transition-colors hover:border-primary/50 hover:bg-accent/40"
            >
              <Dial score={item.score} size="sm" label={item.name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{item.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {item.symbol} · {format(new Date(item.createdAt), "MMM d, yyyy")}
                </span>
                <span className={`mt-1 block text-sm font-semibold ${toneText(VERDICT_SIGN[item.verdict])}`}>
                  {VERDICT_LABEL[item.verdict]}
                  {item.score !== null && <span className="ml-2 tabular-nums">{signed(item.score)}</span>}
                </span>
              </span>
            </Link>
            </TiltCard>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">{DISCLAIMER}</p>
    </section>
  );
}

function Analysis({ symbol }: { symbol: string }) {
  const base = `/api/companies/${encodeURIComponent(symbol)}/sentiment`;
  const report = useSWR<{ report: Report | null; history: HistoryRow[] }>(base, fetcher);
  const run = useSWR<RunStatus>(`${base}/run`, fetcher, {
    refreshInterval: (status) => (status?.job?.state === "running" || status?.job?.state === "queued" ? 2000 : 0),
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const job = run.data?.job ?? null;
  const running = job?.state === "running" || job?.state === "queued";
  const reload = report.mutate;
  useEffect(() => {
    if (job?.state === "done") reload();
  }, [job?.state, job?.startedAt, reload]);

  async function start(again: boolean) {
    setStarting(true);
    setProblem(null);
    try {
      const response = await fetch(`${base}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ again }),
      });
      if (!response.ok) setProblem((await response.json().catch(() => null))?.error ?? "Could not start the analysis");
      await Promise.all([run.mutate(), report.mutate()]);
    } catch {
      setProblem("Could not reach the server.");
    } finally {
      setStarting(false);
    }
  }

  if (report.isLoading) return <Skeleton className="h-40 w-full" />;
  if (report.error) {
    return <p className="text-red-500">{extractErrorMessage(report.error, "Failed to load the sentiment report")}</p>;
  }

  const saved = report.data?.report ?? null;
  const failedStep = job && STEP_IDS.find((id) => job.steps[id] === "failed");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">{saved?.companyName ?? symbol}</h2>
        {saved && <span className="text-sm text-muted-foreground">Analysed {format(new Date(saved.createdAt), "MMM d, yyyy HH:mm")}</span>}
        {run.data?.canRun && !running && job?.state !== "failed" && (
          <Button size="sm" disabled={starting} onClick={() => start(!!saved?.researchIncluded)}>
            {saved?.researchIncluded ? "Run again" : "Analyze"} (uses AI credit)
          </Button>
        )}
      </div>

      {problem && <p className="text-sm text-red-500">{problem}</p>}

      {job && running && (
        <div className="space-y-2">
          <StepList steps={job.steps} />
          <p className="text-sm text-muted-foreground">{job.state === "queued" ? "Waiting for the companies before it." : "This usually takes 3 to 10 minutes."} You can leave the page and come back.</p>
        </div>
      )}

      {job?.state === "failed" && (
        <div className="space-y-3">
          <StepList steps={job.steps} />
          <div className="rounded-lg border border-red-500/50 bg-red-500/10 p-4 text-sm">
            <p className="font-semibold">
              The analysis stopped{failedStep ? ` at ${STEP_LABEL[failedStep]}` : ""}. Nothing was saved.
            </p>
            <p className="mt-1 break-words">{job.error}</p>
            {run.data?.canRun && (
              <Button size="sm" className="mt-3" disabled={starting} onClick={() => start(true)}>
                Try again (uses AI credit)
              </Button>
            )}
          </div>
        </div>
      )}

      {!running &&
        (saved ? (
          <Walkthrough report={saved} history={report.data!.history} />
        ) : (
          <p className="text-sm text-muted-foreground">
            No analysis of {symbol} yet.{!run.data?.canRun && " Running one is switched off here."}
          </p>
        ))}
    </div>
  );
}
