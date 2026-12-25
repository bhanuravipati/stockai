/** Earlier runs, as the Ready to Buy page lists them. Pure and client-safe. */
import type { RunView } from "./run-view";
import type { Verdict } from "./score-types";
import { rankWinners, type WinnerCard } from "./winners";

export interface RecentCompany {
  symbol: string;
  name: string;
  /** Null when this company has no report, because it failed or the run stopped first. */
  result: { total: number | null; verdict: Verdict } | null;
}

export interface RecentRun {
  id: string;
  status: RunView["status"];
  startedAt: string;
  industries: string[];
  /** Best first; the ones with no report last. */
  companies: RecentCompany[];
}

/** Scored again by today's rules at the standard settings, so the list says the same as the run's own page. */
export function recentRun(run: Pick<RunView, "id" | "status" | "companies">, startedAt: string, cards: WinnerCard[]): RecentRun {
  const ranked: RecentCompany[] = rankWinners(cards, { hold: "medium", risk: "medium" }).map(({ card, judgement }) => ({
    symbol: card.symbol, name: card.name, result: { total: judgement.total, verdict: judgement.verdict },
  }));
  const have = new Set(ranked.map((c) => c.symbol));
  const without = run.companies.filter((c) => !have.has(c.symbol)).map(({ symbol, name }) => ({ symbol, name, result: null }));
  return {
    id: run.id, status: run.status, startedAt,
    industries: [...new Set(run.companies.flatMap((c) => (c.industry ? [c.industry] : [])))],
    companies: [...ranked, ...without],
  };
}
