/** Running our tools on the companies of a screen: what is saved about each, what a click would start. Pure and client-safe. */
import type { Verdict as PickVerdict } from "@/lib/picks/score-types";
import { writeState } from "@/lib/picks/url";
import type { Band } from "@/lib/equity/view";
import type { Verdict } from "@/lib/sentiment/types";

/** The tools that run in a queue. Ready to Buy has its own page, as it needs each company's annual report first. */
export type QueueKind = "sentiment" | "research";
export const QUEUE_KINDS: QueueKind[] = ["sentiment", "research"];

/** Each company costs AI credit, so this many in one go. Ready to Buy takes as many. */
export const MOST_AT_ONCE = 10;
/** A report younger than this is not made again from here. */
export const FRESH_DAYS: Record<QueueKind, number> = { sentiment: 1, research: 7 };

type Saved<T> = T & { score: number | null; at: string };
export interface SavedReports {
  sentiment: Saved<{ verdict: Verdict }> | null;
  research: Saved<{ band: Band }> | null;
  picks: Saved<{ verdict: PickVerdict; runId: string }> | null;
}
export interface AnalyseRow extends SavedReports {
  symbol: string;
  name: string;
  industry: string | null;
  /** By metric key, raw as in PeerMetrics. */
  figures: Record<string, number | null>;
}
export interface AnalyseBoard {
  /** The largest ones, at most `BOARD_SIZE`. */
  companies: AnalyseRow[];
  totalMatches: number;
  /** The figures the screen asks about. */
  metricKeys: string[];
}
export const BOARD_SIZE = 200;

export interface QueueJob {
  symbol: string;
  state: "queued" | "running" | "done" | "failed";
  steps: Record<string, string>;
  error?: string;
  startedAt: string;
}
export interface QueueStatus {
  canRun: Record<QueueKind, boolean>;
  jobs: Record<QueueKind, QueueJob[]>;
  /** How many more this month. Null when nothing limits it. */
  left: number | null;
}

export const isFresh = (kind: QueueKind, at: string, now: number): boolean => now - Date.parse(at) < FRESH_DAYS[kind] * 86_400_000;

/** Which of these a run would start, and which already have a fresh report. */
export function split(kind: QueueKind, rows: ({ symbol: string } & Pick<SavedReports, QueueKind>)[], now: number): { start: string[]; fresh: string[] } {
  const fresh = (r: (typeof rows)[number]) => !!r[kind] && isFresh(kind, r[kind].at, now);
  return { start: rows.filter((r) => !fresh(r)).map((r) => r.symbol), fresh: rows.filter(fresh).map((r) => r.symbol) };
}

export type Cell<R> = { kind: "none" } | { kind: "queued" } | { kind: "running"; step: number; of: number } | { kind: "failed"; error: string; report: R | null } | { kind: "report"; report: R };

export function cellOf<R extends { at: string }>(job: QueueJob | undefined, report: R | null): Cell<R> {
  if (job?.state === "queued") return { kind: "queued" };
  if (job?.state === "running") {
    const steps = Object.values(job.steps);
    return { kind: "running", step: Math.min(steps.length, steps.filter((s) => s === "done").length + 1), of: steps.length };
  }
  if (job?.state === "failed" && (!report || report.at < job.startedAt)) return { kind: "failed", error: job.error ?? "It stopped.", report };
  return report ? { kind: "report", report } : { kind: "none" };
}

interface ScreenLink { q: string; in?: string | null; only?: string | null; screen?: string | null }

export function analyseLink({ q, in: families, only, screen }: ScreenLink): string {
  const params = new URLSearchParams({ q });
  for (const [key, value] of Object.entries({ in: families, only, screen })) if (value) params.set(key, value);
  return `/screens/analyse?${params}`;
}

/** Ready to Buy at its review step. It chooses by industry, so a company without one is left out. */
export function readyLink(q: string, picked: Pick<AnalyseRow, "symbol" | "industry">[]): string {
  const known = picked.filter((r) => r.industry);
  return `/ready-to-buy?${writeState({ q, drop: [], ind: [...new Set(known.map((r) => r.industry!))], pick: known.map((r) => r.symbol), hold: "medium", risk: "medium", review: true })}`;
}
