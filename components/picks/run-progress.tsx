"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  CircleIcon,
  InfoIcon,
  Loader2Icon,
  RefreshCwIcon,
  XCircleIcon,
} from "lucide-react";
import type { PickStep } from "@/lib/picks/progress";
import {
  COMPANY_STEPS,
  type RunCompany,
  type RunStepState,
  type RunView,
} from "@/lib/picks/run-view";
import type { Judgement } from "@/lib/picks/score-types";
import { VERDICT_STYLES } from "@/lib/picks/verdict-labels";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type RunCompanyWithMeta = RunCompany & {
  reused?: boolean;
  judgement?: Judgement | null;
};

export type RunViewWithMeta = Omit<RunView, "companies"> & {
  canResume?: boolean;
  canRetry?: boolean;
  companies: RunCompanyWithMeta[];
};

const STEP_LABELS: Record<(typeof COMPANY_STEPS)[number], string> = {
  documents: "Documents",
  team: "Research team",
  challenge: "Challenge",
  check: "Fact check",
  write: "Write-up",
};

const STATE_LABELS: Record<RunStepState, string> = {
  waiting: "Waiting",
  working: "Working",
  done: "Done",
  failed: "Failed",
};

function StateIcon({ state, className }: { state: RunStepState; className?: string }) {
  switch (state) {
    case "done":
      return <CheckCircle2Icon className={cn("size-4 shrink-0 text-emerald-600 dark:text-emerald-400", className)} aria-hidden="true" />;
    case "working":
      return <Loader2Icon className={cn("size-4 shrink-0 animate-spin text-primary", className)} aria-hidden="true" />;
    case "failed":
      return <XCircleIcon className={cn("size-4 shrink-0 text-destructive", className)} aria-hidden="true" />;
    case "waiting":
    default:
      return <CircleIcon className={cn("size-4 shrink-0 text-muted-foreground", className)} aria-hidden="true" />;
  }
}

function overallBadgeVariant(status: RunView["status"]): "default" | "secondary" | "destructive" {
  if (status === "done") return "default";
  if (status === "stopped") return "destructive";
  return "secondary";
}

function overallStatusText(status: RunView["status"]): string {
  if (status === "done") return "Done";
  if (status === "stopped") return "Stopped";
  return "Running";
}

function overallStatusIcon(status: RunView["status"]) {
  if (status === "done") return <CheckCircle2Icon className="size-3.5" aria-hidden="true" />;
  if (status === "stopped") return <AlertTriangleIcon className="size-3.5" aria-hidden="true" />;
  return <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" />;
}

function stepStateFor(company: RunCompany, step: PickStep): RunStepState {
  if (company.done.includes(step)) return "done";
  if (company.state === "failed" && company.step === step) return "failed";
  if (company.state === "working" && company.step === step) return "working";
  return "waiting";
}

export function RunProgress({
  view,
  onChanged,
}: {
  view: RunViewWithMeta;
  onChanged?: () => void;
}) {
  const router = useRouter();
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
          router.push(`/ready-to-buy/run/${encodeURIComponent(body.runId)}`);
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

      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Research run</h1>
            <Badge variant={overallBadgeVariant(view.status)} className="gap-1">
              {overallStatusIcon(view.status)}
              {overallStatusText(view.status)}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {doneCount} of {view.companies.length}{" "}
            {view.companies.length === 1 ? "company" : "companies"} finished
          </p>
        </div>
        <Link href="/ready-to-buy" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}>
          <ArrowLeftIcon />
          Back to Ready to Buy
        </Link>
      </header>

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

      <section aria-labelledby="briefs-heading" className="rounded-lg border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 id="briefs-heading" className="text-sm font-semibold">
              Briefs
            </h2>
            <p className="text-xs text-muted-foreground">
              {view.status === "running" && !view.sample && view.briefs === "waiting"
                ? "First reading prices and figures from Yahoo Finance. This is free and takes a few seconds."
                : "Shared economy and industry background"}
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-sm font-medium">
            <StateIcon state={view.briefs} />
            <span>{STATE_LABELS[view.briefs]}</span>
          </div>
        </div>
      </section>

      <section aria-label="Companies" className="space-y-4">
        {view.companies.map((company) => {
          const completed = COMPANY_STEPS.filter((step) => company.done.includes(step)).length;
          const judgement = company.state === "done" ? company.judgement ?? null : null;
          const verdictStyle = judgement ? VERDICT_STYLES[judgement.verdict] : null;

          return (
            <article key={company.symbol} className="space-y-4 rounded-lg border bg-card p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/company/${encodeURIComponent(company.symbol)}`}
                      className="text-base font-semibold hover:underline"
                    >
                      {company.name}
                    </Link>
                    <span className="font-mono text-xs text-muted-foreground">{company.symbol}</span>
                    {company.reused && (
                      <Badge variant="secondary" className="text-[11px]">
                        Reused, no credit spent
                      </Badge>
                    )}
                  </div>
                  {company.industry && (
                    <p className="text-xs text-muted-foreground">{company.industry}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {completed} of {COMPANY_STEPS.length}
                  </span>
                  <Badge
                    variant={
                      company.state === "failed"
                        ? "destructive"
                        : company.state === "done"
                          ? "default"
                          : "secondary"
                    }
                    className="gap-1"
                  >
                    <StateIcon
                      state={company.state}
                      className={cn(
                        "size-3.5",
                        company.state === "done" && "text-primary-foreground dark:text-primary-foreground",
                        company.state === "failed" && "text-destructive dark:text-destructive"
                      )}
                    />
                    {STATE_LABELS[company.state]}
                  </Badge>
                </div>
              </div>

              {judgement && verdictStyle && (
                <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/20 px-3 py-2 text-xs">
                  <Badge variant="outline" className={cn("font-semibold", verdictStyle.badgeClass)}>
                    {verdictStyle.label}
                  </Badge>
                  <span className="font-semibold tabular-nums">
                    {judgement.total === null ? "—" : `${judgement.total} / 100`}
                  </span>
                  <span className="text-muted-foreground break-words">{judgement.reason}</span>
                </div>
              )}

              <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                {COMPANY_STEPS.map((step) => {
                  const st = stepStateFor(company, step);
                  return (
                    <li
                      key={step}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs sm:flex-col sm:items-start sm:gap-1",
                        st === "done" && "border-emerald-600/30 bg-emerald-500/5",
                        st === "working" && "border-primary/40 bg-primary/5",
                        st === "failed" && "border-destructive/40 bg-destructive/5",
                        st === "waiting" && "border-border bg-muted/30"
                      )}
                    >
                      <span className="font-medium text-foreground">{STEP_LABELS[step]}</span>
                      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                        <StateIcon state={st} className="size-3.5" />
                        <span>{STATE_LABELS[st]}</span>
                      </span>
                    </li>
                  );
                })}
              </ol>

              {company.error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                >
                  <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span className="break-words">{company.error}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-3">
                {company.state === "done" && (
                  <Link
                    href={`/ready-to-buy/run/${encodeURIComponent(view.id)}/${encodeURIComponent(company.symbol)}`}
                    className={buttonVariants({ variant: "outline", size: "xs" })}
                  >
                    Read research
                  </Link>
                )}
                <Link
                  href={`/company/${encodeURIComponent(company.symbol)}`}
                  className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  Open company page
                </Link>
              </div>
            </article>
          );
        })}
      </section>

      <footer className="border-t pt-4 text-xs text-muted-foreground">
        Research to help you decide, not investment advice. Not from a SEBI-registered adviser.
      </footer>
    </div>
  );
}
