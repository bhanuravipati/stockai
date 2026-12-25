/** Which companies go on to research (spec section 7). Pure, so the page can run it as choices change. */
import type { RankedRow } from "./types";

export type ExclusionReason = "too_little_data" | "made_a_loss" | "below_average" | "not_top_three" | "over_the_limit";
export interface Selection {
  finalists: RankedRow[];
  excluded: { row: RankedRow; reason: ExclusionReason }[];
}

export const MAX_FINALISTS = 10;
export const MAX_INDUSTRIES = 10;
const PER_INDUSTRY = 3;
const MIN_SCORE = 50;
const MIN_FIGURES = 5;
const MIN_FIGURES_FINANCIAL = 4;

function disqualified({ company, score, known, financial }: RankedRow): ExclusionReason | null {
  if (score === null || company.netIncome === undefined || known < (financial ? MIN_FIGURES_FINANCIAL : MIN_FIGURES)) return "too_little_data";
  if (company.netIncome <= 0) return "made_a_loss";
  return score < MIN_SCORE ? "below_average" : null;
}

const best = (a: RankedRow, b: RankedRow) => b.score! - a.score! || (b.company.marketCap ?? 0) - (a.company.marketCap ?? 0);

export function selectFinalists(matches: RankedRow[], { industries, dropped }: { industries: string[]; dropped: string[] }): Selection {
  const chosen = new Set(industries);
  if (chosen.size > MAX_INDUSTRIES) throw new RangeError(`Choose at most ${MAX_INDUSTRIES} industries.`);
  const gone = new Set(dropped);
  const excluded: Selection["excluded"] = [];
  const leaders: RankedRow[] = [];
  const others: RankedRow[] = [];

  for (const industry of chosen) {
    const qualified: RankedRow[] = [];
    for (const row of matches) {
      if (row.company.industry !== industry || gone.has(row.company.symbol)) continue;
      const reason = disqualified(row);
      if (reason) excluded.push({ row, reason });
      else qualified.push(row);
    }
    qualified.sort(best);
    const [first, ...rest] = qualified.slice(0, PER_INDUSTRY);
    if (first) leaders.push(first);
    others.push(...rest);
    excluded.push(...qualified.slice(PER_INDUSTRY).map((row) => ({ row, reason: "not_top_three" as const })));
  }

  // There are never more leaders than places, so every industry keeps its best.
  const places = MAX_FINALISTS - leaders.length;
  others.sort(best);
  excluded.push(...others.slice(places).map((row) => ({ row, reason: "over_the_limit" as const })));
  return { finalists: [...leaders, ...others.slice(0, places)].sort(best), excluded };
}
