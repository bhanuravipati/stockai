/** What the screener can use from saved reports: the score and the fair price gap. Pure and client-safe. */
import { REPORT_COLUMNS } from "@/lib/peer-columns";
import type { PeerMetrics } from "@/lib/yfinance";
import { judge } from "./score";
import { valuation } from "./valuation";
import type { WinnerCard } from "./winners";

export type ReportMetrics = Pick<PeerMetrics, "confidenceScore" | "fairPriceGap" | "reportedAt">;

export const usesReports = (metricKeys: string[]): boolean => REPORT_COLUMNS.some(({ key }) => metricKeys.includes(key));

/** Each company's newest report, scored by today's rules at the standard settings, as in Recent runs. `at` is when it was saved. */
export function scoresFrom(reports: { card: WinnerCard; at: string }[]): Map<string, ReportMetrics> {
  const oldestFirst = [...reports].sort((a, b) => a.at.localeCompare(b.at));
  return new Map(oldestFirst.map(({ card, at }) => {
    const { label, gap } = valuation(card.valuation);
    return [card.symbol, {
      confidenceScore: judge(card, { hold: "medium", risk: "medium" }).total ?? undefined,
      fairPriceGap: label === "disagree" ? undefined : (gap ?? undefined),
      reportedAt: at,
    }];
  }));
}

export const withScores = <T extends PeerMetrics>(rows: T[], scores: Map<string, ReportMetrics>): T[] =>
  rows.map((row) => { const found = scores.get(row.symbol); return found ? { ...row, ...found } : row; });
