/** Cash from operations beside net profit, by financial year. agents/picks/picks_agent/cash.py marks it; no AI does. */
import type { CashFlowPeriod } from "@/lib/yfinance";
import type { CompanyInput } from "./types";

const inCrore = (rupees: number) => Math.round(rupees / 1e5) / 100;

/** `fiscal` holds profit in rupees; `rate` turns the statements' currency into rupees. */
export function cashYears(
  rows: Pick<CashFlowPeriod, "date" | "periodType" | "operatingCashFlow">[],
  fiscal: { year: string; profit: number | null }[],
  rate: number | null
): NonNullable<CompanyInput["cashYears"]> {
  if (rate === null) return [];
  const cash = new Map<string, number>(rows.flatMap((r) => (r.periodType === "annual" && Number.isFinite(r.operatingCashFlow) ? [[`FY${r.date.slice(2, 4)}`, r.operatingCashFlow! * rate] as const] : [])));
  return fiscal.flatMap(({ year, profit }) => (profit !== null && cash.has(year) ? [{ year, cash: inCrore(cash.get(year)!), profit: inCrore(profit) }] : []));
}
