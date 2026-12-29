/** How each saved report turned out beside the Nifty. Pure and client-safe. Plan: docs/superpowers/plans/2026-12-25-ready-to-buy-phase-8.md */
import { median } from "@/lib/sentiment/numbers";
import type { Close } from "./beta";
import type { Verdict } from "./score-types";

export const HORIZONS = [30, 90, 180, 365] as const;
export type Horizon = (typeof HORIZONS)[number];
/** Below this many reports of this age, the page draws no conclusion. */
export const ENOUGH = 50;
export const JUDGE_DAYS = 90;
/** A price further than this from the day wanted says little about it. Long market holidays are 4 or 5 days. */
const MOST_AWAY = 10;
const DAY_MS = 86_400_000;
const VERDICTS: Verdict[] = ["top_pick", "wait", "skip", "not_enough_data"];

export interface TrackReport {
  runId: string;
  symbol: string;
  name: string;
  /** As given on the day. Today's rules would be hindsight. */
  verdict: Verdict;
  score: number | null;
  /** The Indian day of the report, YYYY-MM-DD. */
  date: string;
}

export type Outcome = { state: "due"; on: string } | { state: "missing" } | { state: "done"; share: number; nifty: number };
export interface TrackRow extends TrackReport { outcomes: Record<Horizon, Outcome> }

export interface VerdictSummary {
  verdict: Verdict;
  days: Horizon;
  count: number;
  /** The middle return of these reports, and of the Nifty over the same days. */
  share: number | null;
  nifty: number | null;
  /** How many did better than the Nifty. */
  ahead: number;
  /** Results that could not be worked out. */
  missing: number;
}

export interface TrackRecord {
  /** Reports at least 90 days old. */
  old: number;
  enough: boolean;
  nextDue: string | null;
  summary: VerdictSummary[];
  rows: TrackRow[];
}

const indian = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
export const indiaDay = (when: Date): string => indian.format(when);

const addDays = (day: string, days: number) => new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;

/** The day a result falls due, once it is over. */
export const isOver = (date: string, days: number, today: string): boolean => today > addDays(date, days);

export function outcome(date: string, days: Horizon, share: Close[] | null, nifty: Close[] | null, today: string): Outcome {
  const on = addDays(date, days);
  if (!isOver(date, days, today)) return { state: "due", on };
  const level = new Map((nifty ?? []).map((p) => [p.date, p.close]));
  // Only days on which both traded, so the two are measured over the same time.
  const both = (share ?? []).flatMap((p) => {
    const index = level.get(p.date);
    return index && p.close > 0 && p.date >= date && p.date <= on ? [{ date: p.date, share: p.close, nifty: index }] : [];
  }).sort((a, b) => a.date.localeCompare(b.date));
  const [start, end] = [both[0], both.at(-1)];
  if (!start || !end || start === end || daysBetween(date, start.date) > MOST_AWAY || daysBetween(end.date, on) > MOST_AWAY) return { state: "missing" };
  return { state: "done", share: end.share / start.share - 1, nifty: end.nifty / start.nifty - 1 };
}

export function trackRecord(reports: TrackReport[], prices: Map<string, Close[] | null>, nifty: Close[] | null, today: string): TrackRecord {
  const rows = [...reports]
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name))
    .map((r): TrackRow => ({
      ...r,
      outcomes: Object.fromEntries(HORIZONS.map((days) => [days, outcome(r.date, days, prices.get(r.symbol) ?? null, nifty, today)])) as Record<Horizon, Outcome>,
    }));

  const summary = HORIZONS.flatMap((days) => VERDICTS.flatMap((verdict): VerdictSummary[] => {
    const found = rows.filter((r) => r.verdict === verdict).map((r) => r.outcomes[days]);
    const done = found.filter((o) => o.state === "done");
    const missing = found.filter((o) => o.state === "missing").length;
    if (!done.length && !missing) return [];
    const middle = (side: "share" | "nifty") => (done.length ? median(done.map((o) => o[side])) : null);
    return [{ verdict, days, count: done.length, share: middle("share"), nifty: middle("nifty"), ahead: done.filter((o) => o.share > o.nifty).length, missing }];
  }));

  const due = rows.flatMap((r) => HORIZONS.flatMap((days) => { const o = r.outcomes[days]; return o.state === "due" ? [o.on] : []; })).sort();
  const old = rows.filter((r) => isOver(r.date, JUDGE_DAYS, today)).length;
  return { old, enough: old >= ENOUGH, nextDue: due[0] ?? null, summary, rows };
}
