/** A company's statements as its pages show them: in rupees, with years and quarters apart. Client-safe. */
import { latestYearProfit, statementRate } from "@/lib/money";
import type { getCompanyInfo, getFinancialRatios, getFxRateToInr, getIncomeStatement } from "@/lib/yfinance";

export interface RateDeps {
  getFinancialRatios: typeof getFinancialRatios;
  getFxRateToInr: typeof getFxRateToInr;
  getCompanyInfo: typeof getCompanyInfo;
  getIncomeStatement: typeof getIncomeStatement;
}

/** The currency the statements are in, and what turns them into rupees. Null is not known, which must never be read as rupees. */
export interface StatementMoney {
  currency: string | null;
  rate: number | null;
}

type Period = { date: string; periodType: "annual" | "quarterly" };

export async function rupeeRate(deps: RateDeps, symbol: string, exchange?: string, income?: (Period & { netIncome?: number })[]): Promise<StatementMoney> {
  const { financialCurrency: currency, peRatio } = await deps.getFinancialRatios(symbol, exchange);
  if (!currency) return { currency: null, rate: null };
  const labelled = await deps.getFxRateToInr(currency);
  if (labelled === 1 || labelled === null || !peRatio) return { currency, rate: labelled };
  // The label can be wrong, so the yearly profit is checked against the market value and P/E.
  const [info, rows] = await Promise.all([deps.getCompanyInfo(symbol, exchange), income ?? deps.getIncomeStatement(symbol, exchange)]);
  const rate = statementRate({ rate: labelled, profit: latestYearProfit(rows), expectedProfit: info?.marketCap ? info.marketCap / peRatio : null });
  return { currency: rate === 1 ? "INR" : currency, rate };
}

const NOT_MONEY = new Set(["taxRateForCalcs", "basicAverageShares", "dilutedAverageShares", "sharesOutstanding"]);

export function inRupees<T extends Period>(rows: T[], rate: number): T[] {
  if (rate === 1) return rows;
  return rows.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === "number" && !NOT_MONEY.has(key) ? value * rate : value])) as T);
}

/** What a statement route answers with. */
export interface StatementsAnswer<T> {
  statements: T[];
  /** Set when the figures were turned into rupees from another currency. */
  converted?: { currency: string; rate: number };
  refreshing?: boolean;
}

export const CURRENCY_UNKNOWN = "Yahoo Finance did not say which currency these figures are in, so they are not shown. Try again in a moment.";

/** The answer in rupees, or null when the currency or its rate is not known. */
export function rupeeAnswer<T extends Period>(rows: T[], { currency, rate }: StatementMoney): StatementsAnswer<T> | null {
  if (rate === null || !currency) return null;
  return { statements: inRupees(rows, rate), ...(rate !== 1 && { converted: { currency, rate } }) };
}

/** Years and quarters never stand in one row of columns. A period Yahoo lists without any of these main figures is left out. */
export function splitPeriods<T extends { periodType?: "annual" | "quarterly" }>(rows: T[], keys: string[]): { annual: T[]; quarterly: T[] } {
  const filled = rows.filter((row) => keys.some((key) => (row as Record<string, unknown>)[key] != null));
  return { annual: filled.filter((r) => r.periodType !== "quarterly"), quarterly: filled.filter((r) => r.periodType === "quarterly") };
}

/** One kind of period for the charts: years, unless there are too few to compare. */
export function forTrend<T extends { periodType?: "annual" | "quarterly" }>(rows: T[]): T[] {
  const annual = rows.filter((r) => r.periodType !== "quarterly");
  const quarterly = rows.filter((r) => r.periodType === "quarterly");
  return annual.length > 1 || quarterly.length < 2 ? (annual.length ? annual : quarterly) : quarterly;
}
