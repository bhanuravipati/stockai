"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { Loader2Icon, CheckIcon, XIcon, DownloadIcon, SparklesIcon } from "lucide-react";
import { DocumentsPanel } from "@/components/research/documents-panel";
import { ReportView, type ScoreHistoryRow } from "@/components/research/report-view";
import { fraunces } from "@/components/research/fonts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RESEARCH_STEPS, type ResearchStep } from "@/lib/equity/progress";
import type { EquityReport } from "@/lib/equity/types";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";

const STEP_LABEL: Record<ResearchStep, string> = {
  documents: "Documents", plan: "Plan", fundamentals: "Fundamentals", macro: "Economy", industry: "Industry", sentiment: "Management", verify: "Checking", report: "Report",
};
type StepState = "waiting" | "working" | "done" | "failed";
interface RunStatus {
  canRun: boolean;
  job: { state: "queued" | "running" | "done" | "failed"; steps: Partial<Record<ResearchStep, StepState>>; error?: string } | null;
}
interface Saved {
  report: EquityReport | null;
  createdAt: string | null;
  history: ScoreHistoryRow[];
}

/** Opens the browser's print dialog, named so that "Save as PDF" suggests a good file name. */
function downloadPdf(report: EquityReport) {
  const before = document.title;
  document.title = `${report.symbol}-research-${report.asOf}`;
  window.addEventListener("afterprint", () => (document.title = before), { once: true });
  window.print();
}


function Steps({ steps }: { steps: Partial<Record<ResearchStep, StepState>> }) {
  return (
    <ol className="grid grid-cols-2 gap-3 rounded-2xl border border-r-line bg-r-raised p-4 sm:grid-cols-4 lg:grid-cols-8">
      {RESEARCH_STEPS.map((id, i) => {
        const state = steps[id] ?? "waiting";
        return (
          <li key={id} className="flex items-center gap-2.5 text-sm">
            <span
              className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                state === "done" ? "bg-r-good text-r-on-accent" : state === "working" ? "bg-r-accent text-r-on-accent" : state === "failed" ? "bg-r-bad text-r-on-accent" : "bg-r-line text-r-soft"
              }`}
            >
              {state === "done" ? <CheckIcon className="size-3.5" aria-hidden /> : state === "working" ? <Loader2Icon className="size-3.5 animate-spin" aria-hidden /> : state === "failed" ? <XIcon className="size-3.5" aria-hidden /> : i + 1}
            </span>
            <span className={state === "waiting" ? "text-r-soft" : "font-medium text-r-ink"}>{STEP_LABEL[id]}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function ResearchView({ symbol }: { symbol: string }) {
  const base = `/api/companies/${encodeURIComponent(symbol)}/research`;
  const saved = useSWR<Saved>(base, fetcher);
  const run = useSWR<RunStatus>(`${base}/run`, fetcher, { refreshInterval: (s) => (s?.job?.state === "running" || s?.job?.state === "queued" ? 2000 : 0) });
  const [problem, setProblem] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const job = run.data?.job ?? null;
  const running = job?.state === "running" || job?.state === "queued";
  const reload = saved.mutate;
  useEffect(() => {
    if (job?.state === "done") reload();
  }, [job?.state, reload]);

  async function start() {
    setStarting(true);
    setProblem(null);
    try {
      const response = await fetch(`${base}/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!response.ok) setProblem((await response.json().catch(() => null))?.error ?? "Could not start the research");
      await run.mutate();
    } catch {
      setProblem("Could not reach the server.");
    } finally {
      setStarting(false);
    }
  }

  if (saved.isLoading) return <Skeleton className="h-96 w-full rounded-3xl" />;
  if (saved.error) return <p className="text-red-500">{extractErrorMessage(saved.error, "Failed to load the research report")}</p>;

  const data = saved.data;
  const failedStep = job && RESEARCH_STEPS.find((id) => job.steps[id] === "failed");
  return (
    <div className={`research ${fraunces.variable} space-y-6 text-r-ink`}>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        {run.data?.canRun && !running && job?.state !== "failed" && (
          <Button
            size="lg"
            disabled={starting}
            onClick={start}
            className="h-10 gap-2 rounded-full bg-r-accent px-5 text-r-on-accent shadow-sm hover:bg-r-accent/90"
          >
            <SparklesIcon className="size-4" aria-hidden />
            {data?.report ? "Research again" : "Start research"} on {decodeURIComponent(symbol)}
            <span className="text-xs font-normal opacity-75">uses AI credit</span>
          </Button>
        )}
        {data?.report && (
          <Button size="lg" variant="outline" className="h-10 gap-2 rounded-full border-r-line bg-r-raised px-5" onClick={() => downloadPdf(data.report!)}>
            <DownloadIcon className="size-4" aria-hidden /> Download PDF
          </Button>
        )}
      </div>
      {problem && <p className="text-sm text-red-500">{problem}</p>}
      {!running && run.data?.canRun && <DocumentsPanel symbol={symbol} />}

      {running && job && (
        <div className="space-y-2">
          <Steps steps={job.steps} />
          <p className="text-sm text-r-soft">{job.state === "queued" ? "Waiting for the companies before it." : "This can take several minutes."} You can leave the page and come back.</p>
        </div>
      )}
      {job?.state === "failed" && (
        <div className="space-y-3">
          <Steps steps={job.steps} />
          <div className="rounded-2xl border border-r-bad/40 bg-r-bad/10 p-5 text-sm">
            <p className="font-semibold">The research stopped{failedStep ? ` at ${STEP_LABEL[failedStep]}` : ""}. Nothing was saved.</p>
            <p className="mt-1 break-words">{job.error}</p>
            {run.data?.canRun && (
              <Button size="lg" className="mt-3 rounded-full bg-r-accent px-5 text-r-on-accent hover:bg-r-accent/90" disabled={starting} onClick={start}>Try again (uses AI credit)</Button>
            )}
          </div>
        </div>
      )}

      {!running &&
        (data?.report ? (
          <ReportView report={data.report} createdAt={data.createdAt} history={data.history} />
        ) : (
          <div className="rounded-3xl border border-dashed border-r-line bg-r-surface p-10 text-center">
            <h2 className="font-display text-2xl font-semibold">No research for {decodeURIComponent(symbol)} yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-r-soft">
              {run.data?.canRun ? "Add its annual report or investor presentation if you have them, then start the research." : "Running research is switched off here. A saved report can be loaded with npm run import:research."}
            </p>
          </div>
        ))}
    </div>
  );
}
