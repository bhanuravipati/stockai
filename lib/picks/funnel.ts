/** A screen over the whole snapshot: everyone is ranked first, then the query picks who is shown. */
import { evaluateRow, type ScreenPlan } from "@/lib/screener/evaluator";
import type { PeerFetchResult } from "@/lib/yfinance";
import { rankUniverse } from "./rank";
import type { RankedRow } from "./types";

export interface Funnel {
  matches: RankedRow[];
  universeSize: number;
  /** All companies of each industry, so the page can say "6 of 31 passed". */
  industryCounts: Record<string, number>;
}

export function buildFunnel(rows: PeerFetchResult[], plan: ScreenPlan): Funnel {
  const sector = plan.sector?.yahooSector;
  const industryCounts: Record<string, number> = {};
  for (const { industry } of rows) if (industry) industryCounts[industry] = (industryCounts[industry] ?? 0) + 1;
  const matches = rankUniverse(rows)
    .filter(({ company }) => (!sector || company.sector === sector) && evaluateRow(plan.rowAst, company))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (b.company.marketCap ?? 0) - (a.company.marketCap ?? 0));
  return { matches, universeSize: rows.length, industryCounts };
}
