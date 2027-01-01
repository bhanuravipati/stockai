"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  FileTextIcon,
  InfoIcon,
  Loader2Icon,
  PenLineIcon,
  RefreshCwIcon,
  ScaleIcon,
  ShieldCheckIcon,
  SwordsIcon,
  UsersIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import {
  COMPANY_STEPS,
  finishedSteps,
  STEP_LABELS,
  type RunCompany,
  type RunLog,
  type RunStepState,
  type RunView,
} from "@/lib/picks/run-view";
import { settingsQuery } from "@/lib/picks/url";
import type { WinnerCard } from "@/lib/picks/winners";
import { useRunSettings } from "@/components/picks/run-settings";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { laneColor, RunLogPanel } from "./run-log";
import { VerdictBadge } from "./verdict-parts";

export type RunViewWithCards = RunView & {
  /** One for each finished company. Null when the results could not be read. */
  cards: WinnerCard[] | null;
};

type CompanyStep = (typeof COMPANY_STEPS)[number];

const STEPS: Record<CompanyStep, { icon: LucideIcon; about: string }> = {
  documents: { icon: FileTextIcon, about: "Reading the reports you added" },
  team: { icon: UsersIcon, about: "Analysts are looking for answers" },
  challenge: { icon: SwordsIcon, about: "Arguing the case against the company" },
  check: { icon: ShieldCheckIcon, about: "Checking every claim against its page" },
  write: { icon: PenLineIcon, about: "Writing the report" },
  value: { icon: ScaleIcon, about: "Looking at what could make the fair price wrong" },
};

const STATE_LABELS: Record<RunStepState, string> = { waiting: "Waiting", working: "Working", done: "Done", failed: "Failed" };

function stepStateFor(company: RunCompany, step: CompanyStep): RunStepState {
  if (finishedSteps(company).includes(step)) return "done";
  if (company.step === step && (company.state === "failed" || company.state === "working")) return company.state;
  return "waiting";
}

/** Time on the clock: ticking while the run goes, then what it took. */
function Elapsed({ view }: { view: RunView }) {
  const [now, setNow] = useState(() => Date.now());
  const running = view.status === "running";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  const last = view.log?.at(-1)?.at;
  if (!view.startedAt || (!running && !last)) return null;
  const seconds = Math.max(0, Math.floor(((running ? now : Date.parse(last!)) - Date.parse(view.startedAt)) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return <Count label={running ? "Running for" : "Took"} value={`${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`} />;
}

function Count({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tracking-tight tabular-nums">{value}</dd>
    </div>
  );
}

/** The six steps as one line, with light running into the step at work. */
function Track({ company, color }: { company: RunCompany; color: string }) {
  return (
    <ol className="grid grid-cols-6">
      {COMPANY_STEPS.map((step, i) => {
        const state = stepStateFor(company, step);
        const Icon = state === "done" ? CheckIcon : state === "failed" ? XIcon : STEPS[step].icon;
        return (
          <li key={step} className="relative flex flex-col items-center gap-1.5">
            {i > 0 && (
              <span aria-hidden className="absolute top-4 right-[calc(50%+1.25rem)] left-[calc(-50%+1.25rem)] h-0.5 overflow-hidden rounded-full bg-border">
                {state === "done" && <span className="absolute inset-0" style={{ background: color }} />}
                {state === "working" && <span className="run-comet absolute inset-y-0 left-0 w-1/2" style={{ background: `linear-gradient(90deg, transparent, ${color})` }} />}
              </span>
            )}
            <span className="relative flex size-8 items-center justify-center">
              {state === "working" && <span aria-hidden className="run-ring absolute inset-0 rounded-full border-2" style={{ borderColor: color }} />}
              <span
                className={cn(
                  "relative flex size-8 items-center justify-center rounded-full border",
                  state === "waiting" && "bg-card text-muted-foreground",
                  state === "failed" && "border-destructive bg-destructive/15 text-destructive"
                )}
                style={
                  state === "done" ? { borderColor: color, color, background: `color-mix(in oklab, ${color} 16%, var(--card))` }
                  : state === "working" ? { borderColor: color, background: color, color: "var(--background)", boxShadow: `0 0 24px color-mix(in oklab, ${color} 60%, transparent)` }
                  : undefined
                }
              >
                <Icon className="size-4" aria-hidden />
              </span>
            </span>
            <span className={cn("hidden text-center text-xs whitespace-nowrap", company.state !== "waiting" && "sm:block", state === "working" ? "font-semibold" : "text-muted-foreground")}>{STEP_LABELS[step]}</span>
            <span className="sr-only">{STEP_LABELS[step]}: {STATE_LABELS[state]}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** What is happening this moment, in the agents' own words when there are any. */
function Now({ line, fallback }: { line?: RunLog; fallback: string }) {
  return <p key={line?.n ?? fallback} title={line?.text} className={cn("run-line truncate font-mono text-xs", line ? "text-foreground" : "text-muted-foreground")}>{line?.text ?? fallback}</p>;
}

function Lane({ company, view, index, href }: { company: RunCompany; view: RunView; index: number; href: string }) {
  const color = laneColor(index);
  const { state, judgement } = company;
  const step = COMPANY_STEPS.find((s) => s === company.step);
  const latest = view.log?.findLast((l) => l.company === company.symbol && l.kind !== "ai");
  return (
    <li
      className={cn("relative grid items-center gap-x-8 gap-y-4 px-5 transition-opacity lg:grid-cols-[15rem_minmax(0,1fr)_8.5rem]", state === "waiting" ? "py-3 opacity-70" : "py-5")}
      style={state === "working" ? { background: `linear-gradient(90deg, color-mix(in oklab, ${color} 13%, transparent), transparent 65%)` } : undefined}
    >
      {state === "working" && <span aria-hidden className="absolute inset-y-0 left-0 w-0.5" style={{ background: color }} />}
      <div className="min-w-0 space-y-1">
        <Link href={`/company/${encodeURIComponent(company.symbol)}`} className="block truncate font-semibold underline-offset-4 hover:underline" title={company.name}>{company.name}</Link>
        <p className="truncate text-xs text-muted-foreground">
          <span className="font-mono font-semibold" style={{ color }}>{company.symbol}</span>
          {company.industry && ` · ${company.industry}`}
        </p>
        {company.reused && <Badge variant="secondary" className="text-[11px]">Reused, no credit spent</Badge>}
      </div>

      <div className="min-w-0 space-y-3">
        <Track company={company} color={color} />
        {state === "working" && <Now line={latest} fallback={step ? STEPS[step].about : "Working"} />}
        {state === "waiting" && view.status === "running" && latest && <Now line={latest} fallback="" />}
      </div>

      <div className="flex items-center justify-between gap-3 lg:flex-col lg:items-end lg:gap-1.5">
        {state === "done" && company.gone ? (
          <span className="text-sm text-muted-foreground">No saved report</span>
        ) : state === "done" ? (
          <>
            {judgement && (
              <span className="flex items-center gap-2">
                <VerdictBadge verdict={judgement.verdict} />
                <span className="text-2xl font-semibold tabular-nums">{judgement.total ?? "—"}</span>
              </span>
            )}
            <Link href={href} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Read research<span className="sr-only"> on {company.name}</span> <ArrowRightIcon />
            </Link>
          </>
        ) : (
          <span className={cn("text-sm font-medium", state === "failed" ? "text-destructive" : state === "waiting" && "text-muted-foreground")}>
            {state === "working" && step ? (
              <>
                <span className="sm:hidden">{STEP_LABELS[step]}, </span>
                <span className="lowercase sm:normal-case">Step {COMPANY_STEPS.indexOf(step) + 1} of {COMPANY_STEPS.length}</span>
              </>
            ) : STATE_LABELS[state]}
          </span>
        )}
      </div>

      {company.error && (
        <p role="alert" className="flex items-start gap-2 text-sm text-destructive lg:col-span-full">
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{company.error}</span>
        </p>
      )}
    </li>
  );
}

export function RunProgress({
  view,
  embedded = false,
  onChanged,
}: {
  view: RunView;
  /** Inside the results page, which has its own heading and footer. */
  embedded?: boolean;
  onChanged?: () => void;
}) {
  const router = useRouter();
  const [settings] = useRunSettings();
  const [acting, setActing] = useState<"resume" | "retry" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const doneCount = view.companies.filter((c) => c.state === "done").length;

  async function handleAction(kind: "resume" | "retry") {
    setActing(kind);
    setActionError(null);
    try {
      const res = await fetch(`/api/picks/run/${encodeURIComponent(view.id)}/${kind}`, {
        method: "POST",
      });
      const body = (await res.json().catch(() => null)) as { runId?: unknown; error?: unknown } | null;
      if (res.status === 202) {
        if (kind === "retry" && typeof body?.runId === "string" && body.runId) {
          router.push(`/ready-to-buy/run/${encodeURIComponent(body.runId)}${settingsQuery(settings)}`);
          return;
        }
        onChanged?.();
        return;
      }
      setActionError(
        typeof body?.error === "string" && body.error
          ? body.error
          : `Could not ${kind} this run (${res.status}).`
      );
    } catch {
      setActionError(`Could not reach the server to ${kind} this run.`);
    } finally {
      setActing(null);
    }
  }

  return (
    <div className="space-y-6">
      {view.sample && (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground"
        >
          <InfoIcon className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <p className="font-medium">Sample data: no AI research has run yet</p>
        </div>
      )}

      {!embedded && (
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-3xl font-semibold tracking-tight">
              {view.status === "running" ? "Research is under way" : view.status === "done" ? "Research finished" : "Research stopped"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {view.status === "running" ? "You can leave this page. The run carries on as long as the app is running on this computer." : "Everything the run did is in the log below."}
            </p>
          </div>
          <Link href="/ready-to-buy" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeftIcon />
            Back to Ready to Buy
          </Link>
        </header>
      )}

      {(view.canResume || view.canRetry) && (
        <div className="space-y-2 rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            {view.canResume && (
              <Button size="sm" onClick={() => handleAction("resume")} disabled={acting !== null}>
                {acting === "resume" ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
                Resume
              </Button>
            )}
            {view.canRetry && (
              <Button
                size="sm"
                variant={view.canResume ? "outline" : "default"}
                onClick={() => handleAction("retry")}
                disabled={acting !== null}
              >
                {acting === "retry" ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
                Retry failed companies
              </Button>
            )}
            {!view.sample && (
              <p className="text-xs text-muted-foreground">
                May use AI credit. Finished steps are not repeated.
              </p>
            )}
          </div>
          {actionError && (
            <p role="alert" className="text-xs text-destructive break-words">
              {actionError}
            </p>
          )}
        </div>
      )}

      {view.status === "stopped" && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm"
        >
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-medium text-destructive">This run stopped before finishing.</p>
            {view.error && <p className="text-xs text-muted-foreground break-words">{view.error}</p>}
          </div>
        </div>
      )}

      <section aria-label="Companies" className="glass depth relative isolate overflow-hidden rounded-2xl border">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_45%_60%_at_85%_0%,color-mix(in_oklab,var(--chart-5)_22%,transparent),transparent),radial-gradient(ellipse_40%_50%_at_5%_0%,color-mix(in_oklab,var(--chart-1)_18%,transparent),transparent)]" />
        <div className="space-y-4 px-5 py-5">
          <dl className="grid grid-cols-2 gap-x-8 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-12">
            <Count label={view.companies.length === 1 ? "Company finished" : "Companies finished"} value={`${doneCount} of ${view.companies.length}`} />
            <Elapsed view={view} />
            {view.counts && !view.sample && (
              <>
                <Count label="Web searches" value={view.counts.search ?? 0} />
                <Count label="Pages and figures read" value={view.counts.read ?? 0} />
                <Count label="Document questions" value={view.counts.ask ?? 0} />
                <Count label="AI answers" value={view.counts.ai ?? 0} />
              </>
            )}
          </dl>
          {view.status === "running" && view.briefs !== "done" && (
            <div className="flex items-center gap-3 rounded-xl border bg-background/50 px-4 py-3">
              <Loader2Icon className="size-4 shrink-0 text-chart-1 motion-safe:animate-spin" aria-hidden />
              <div className="min-w-0">
                <p className="text-sm font-medium">{view.briefs === "working" ? "Reading up on the economy and the industry" : view.sample ? "Starting" : "Reading prices and figures"}</p>
                <Now
                  line={view.briefs === "working" ? view.log?.findLast((l) => l.step === "briefs") : undefined}
                  fallback={view.briefs === "working" ? "Shared by every company" : view.sample ? "The sample is about to begin" : "From Yahoo Finance, free"}
                />
              </div>
            </div>
          )}
        </div>
        <ol className="divide-y border-t">
          {view.companies.map((company, i) => (
            <Lane
              key={company.symbol}
              company={company}
              view={view}
              index={i}
              href={`/ready-to-buy/run/${encodeURIComponent(view.id)}/${encodeURIComponent(company.symbol)}${settingsQuery(settings)}`}
            />
          ))}
        </ol>
      </section>

      <RunLogPanel view={view} />

      {!embedded && (
      <footer className="border-t pt-4 text-xs text-muted-foreground">
        Research to help you decide, not investment advice. Not from a SEBI-registered adviser.
      </footer>
      )}
    </div>
  );
}
