"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Loader2Icon, CheckIcon, CircleIcon, XIcon, DownloadIcon } from "lucide-react";
import { ReportView, type ScoreHistoryRow } from "@/components/research/report-view";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RESEARCH_STEPS, type ResearchStep } from "@/lib/equity/progress";
import type { EquityReport } from "@/lib/equity/types";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";

const STEP_LABEL: Record<ResearchStep, string> = {
  documents: "Documents", plan: "Plan", fundamentals: "Fundamentals", macro: "Economy", sentiment: "Management", verify: "Checking", report: "Report",
};
type StepState = "waiting" | "working" | "done" | "failed";
interface RunStatus {
  canRun: boolean;
  job: { state: "running" | "done" | "failed"; steps: Partial<Record<ResearchStep, StepState>>; error?: string } | null;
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

const ICON = { waiting: CircleIcon, working: Loader2Icon, done: CheckIcon, failed: XIcon } as const;

function Steps({ steps }: { steps: Partial<Record<ResearchStep, StepState>> }) {
  return (
    <ol className="glass flex flex-wrap gap-x-4 gap-y-1 rounded-2xl border p-3 text-sm">
      {RESEARCH_STEPS.map((id) => {
        const state = steps[id] ?? "waiting";
        const Icon = ICON[state];
        return (
          <li key={id} className="flex items-center gap-2 px-2 py-1">
            <Icon className={`size-4 ${state === "working" ? "animate-spin text-primary" : state === "failed" ? "text-red-500" : state === "done" ? "text-primary" : "text-muted-foreground"}`} aria-hidden />
            <span className={state === "waiting" ? "text-muted-foreground" : "font-medium"}>{STEP_LABEL[id]}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** `autoStart` begins a run as soon as it is known that the company has no report and running is allowed. */
export function ResearchView({ symbol, autoStart = false }: { symbol: string; autoStart?: boolean }) {
  const base = `/api/companies/${encodeURIComponent(symbol)}/research`;
  const saved = useSWR<Saved>(base, fetcher);
  const run = useSWR<RunStatus>(`${base}/run`, fetcher, { refreshInterval: (s) => (s?.job?.state === "running" ? 2000 : 0) });
  const [problem, setProblem] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const job = run.data?.job ?? null;
  const running = job?.state === "running";
  const reload = saved.mutate;
  useEffect(() => {
    if (job?.state === "done") reload();
  }, [job?.state, reload]);

  const tried = useRef(false);
  useEffect(() => {
    if (!autoStart || tried.current || !saved.data || !run.data) return;
    if (saved.data.report || !run.data.canRun || run.data.job) return;
    tried.current = true;
    void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, saved.data, run.data]);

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

  if (saved.isLoading) return <Skeleton className="h-64 w-full" />;
  if (saved.error) return <p className="text-red-500">{extractErrorMessage(saved.error, "Failed to load the research report")}</p>;

  const data = saved.data;
  const failedStep = job && RESEARCH_STEPS.find((id) => job.steps[id] === "failed");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        {run.data?.canRun && !running && job?.state !== "failed" && (
          <Button size="sm" disabled={starting} onClick={start}>
            {data?.report ? "Research again" : "Research this company"} (uses AI credit)
          </Button>
        )}
        {data?.report && (
          <Button size="sm" variant="outline" onClick={() => downloadPdf(data.report!)}>
            <DownloadIcon className="size-4" aria-hidden /> Download PDF
          </Button>
        )}
      </div>
      {problem && <p className="text-sm text-red-500">{problem}</p>}

      {running && job && (
        <div className="space-y-2">
          <Steps steps={job.steps} />
          <p className="text-sm text-muted-foreground">This can take several minutes. You can leave the page and come back.</p>
        </div>
      )}
      {job?.state === "failed" && (
        <div className="space-y-3">
          <Steps steps={job.steps} />
          <div className="rounded-lg border border-red-500/50 bg-red-500/10 p-4 text-sm">
            <p className="font-semibold">The research stopped{failedStep ? ` at ${STEP_LABEL[failedStep]}` : ""}. Nothing was saved.</p>
            <p className="mt-1 break-words">{job.error}</p>
            {run.data?.canRun && (
              <Button size="sm" className="mt-3" disabled={starting} onClick={start}>Try again (uses AI credit)</Button>
            )}
          </div>
        </div>
      )}

      {!running &&
        (data?.report ? (
          <ReportView report={data.report} createdAt={data.createdAt} history={data.history} />
        ) : (
          <div className="rounded-lg border bg-card p-6">
            <h2 className="mb-1 text-lg font-semibold">No research report for {decodeURIComponent(symbol)} yet.</h2>
            <p className="text-sm text-muted-foreground">
              {run.data?.canRun ? "Start one above." : "Running research is switched off here. A saved report can be loaded with npm run import:research."}
            </p>
          </div>
        ))}
    </div>
  );
}
