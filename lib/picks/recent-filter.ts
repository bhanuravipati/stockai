/** Filters for the Recent runs list. They live in the link, under names of their own: the page's `ind` picks industries for a new run. */
import type { RecentCompany, RecentRun } from "./recent";
import type { Verdict } from "./score-types";
import { VALUATION_LABELS, type ValuationLabel } from "./valuation";
import { VERDICT_STYLES } from "./verdict-labels";

export interface RecentFilter {
  industry: string | null;
  /** The least confidence score. */
  min: number | null;
  verdict: Verdict | null;
  valuation: ValuationLabel | null;
}

export const NO_FILTER: RecentFilter = { industry: null, min: null, verdict: null, valuation: null };
const NAMES: Record<keyof RecentFilter, string> = { industry: "rind", min: "rmin", verdict: "rverdict", valuation: "rval" };

const oneOf = <T extends string>(allowed: Record<T, unknown>, value: string | null) => (value !== null && Object.hasOwn(allowed, value) ? (value as T) : null);

export function readFilter(params: URLSearchParams): RecentFilter {
  const min = Number(params.get(NAMES.min) || NaN);
  return {
    industry: params.get(NAMES.industry) || null,
    min: min > 0 && min <= 100 ? min : null,
    verdict: oneOf(VERDICT_STYLES, params.get(NAMES.verdict)),
    valuation: oneOf(VALUATION_LABELS, params.get(NAMES.valuation)),
  };
}

/** The link's query with this filter in place of the last one. */
export function withFilter(params: URLSearchParams, filter: RecentFilter): string {
  const next = new URLSearchParams(params);
  for (const key of Object.keys(NAMES) as (keyof RecentFilter)[]) {
    const value = filter[key];
    if (value === null) next.delete(NAMES[key]);
    else next.set(NAMES[key], String(value));
  }
  return next.toString();
}

export const isFiltered = (filter: RecentFilter) => Object.values(filter).some((v) => v !== null);

export function filterRuns(runs: RecentRun[], { industry, min, verdict, valuation }: RecentFilter): RecentRun[] {
  const fits = ({ industry: own, result }: RecentCompany) =>
    (industry === null || own === industry) &&
    (min === null || (result?.total ?? -1) >= min) &&
    (verdict === null || result?.verdict === verdict) &&
    (valuation === null || result?.valuation === valuation);
  return runs.map((run) => ({ ...run, companies: run.companies.filter(fits) })).filter((run) => run.companies.length > 0);
}
