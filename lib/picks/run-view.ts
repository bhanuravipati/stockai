/** What the run screen is told. No server code, so client code can import it. */
import type { ExclusionReason } from "./finalists";
import type { LogKind, PickLog, PickStep } from "./progress";
import type { Judgement } from "./score-types";

export type RunStepState = "waiting" | "working" | "done" | "failed";

/** The six saved steps, in order. */
export const COMPANY_STEPS = ["documents", "team", "challenge", "check", "write", "value"] as const satisfies readonly PickStep[];

export const STEP_LABELS: Record<PickStep, string> = {
  briefs: "Background reading",
  documents: "Documents",
  team: "Research team",
  challenge: "Challenge",
  check: "Fact check",
  write: "Write-up",
  value: "Valuation",
  output: "Report",
};

/** One line of the run's log. `n` counts up, so a line keeps its identity when the oldest are dropped. */
export interface RunLog extends PickLog {
  n: number;
  at: string;
}

export interface RunCompany {
  symbol: string;
  name: string;
  industry: string | null;
  state: RunStepState;
  /** The step being worked on, or the one that failed. */
  step: PickStep | null;
  /** Finished steps, from COMPANY_STEPS. */
  done: PickStep[];
  error: string | null;
  /** True when research from the last 7 days was used, so no credit was spent. */
  reused: boolean;
  /** The result at the standard settings. Null until done, and always null for sample data. */
  judgement: Judgement | null;
  /** Finished, but its saved report was deleted since. */
  gone?: boolean;
}

/** A finished company did every step there was: "value" was added after the first runs were saved. */
export const finishedSteps = ({ state, done }: Pick<RunCompany, "state" | "done">): PickStep[] => (state === "done" ? [...COMPANY_STEPS] : done);

/** How the companies of a run were chosen. */
export interface RunFunnel {
  /** Companies the screen went through, that passed it, and that are in the chosen industries. */
  screened: number;
  matched: number;
  inIndustries: number;
  /** In the chosen industries, but not studied. "not_chosen": it qualified, and the investor unticked it. */
  leftOut: { symbol: string; name: string; reason: ExclusionReason | "not_chosen" }[];
}

export interface RunView {
  id: string;
  status: "running" | "done" | "stopped";
  /** True while the research is made-up sample data. */
  sample: boolean;
  briefs: "waiting" | "working" | "done";
  companies: RunCompany[];
  /** Missing on older runs, and on a new try of failed companies. */
  funnel?: RunFunnel;
  /** When this run was started, or last carried on. Missing on older runs. */
  startedAt?: string;
  /** The newest lines of what happened, oldest first. Missing on runs from before there was a log. */
  log?: RunLog[];
  /** How often each kind of line was written, dropped lines included. */
  counts?: Partial<Record<LogKind, number>>;
  /** Why a stopped run stopped. */
  error: string | null;
  /** Stopped with companies unfinished: carrying on pays only for the steps that are missing. */
  canResume: boolean;
  /** Finished, but some companies failed: a new run can try just those. */
  canRetry: boolean;
}
