/** The company tabs' figures in rupees, whatever currency Yahoo holds them in. */
import { latestYearProfit, statementRate } from "./money";
import type { getCompanyInfo, getFinancialRatios, getFxRateToInr, getIncomeStatement, getMarketSeries, MarketPoint, StockRatios } from "./yfinance";

export interface RupeeDeps {
  getFinancialRatios: typeof getFinancialRatios;
  getFxRateToInr: typeof getFxRateToInr;
  getCompanyInfo: typeof getCompanyInfo;
  getIncomeStatement: typeof getIncomeStatement;
  getMarketSeries: typeof getMarketSeries;
}

/** Set when figures were converted. `rate` is today's; `ownRates` is false when any period had to use it because its own was not known. */
export type Converted = { currency: string; rate: number; ownRates: boolean } | null;

const NOT_MONEY = new Set(["basicAverageShares", "dilutedAverageShares", "taxRateForCalcs"]);

const DAY_MS = 86_400_000;
/** Longer than any market holiday. */
const STALE_DAYS = 10;

const times = <T extends object>(row: T, rateFor: (key: string) => number): T =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === "number" && !NOT_MONEY.has(key) ? value * rateFor(key) : value])) as T;

function monthsBefore(date: string, months: number): string {
  const d = new Date(date);
  // Day 0 of a month is the last day of the one before, so month ends stay month ends.
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months + 1, 0)).toISOString().slice(0, 10);
}

/** The last close on or before a day. */
function rateOn(history: MarketPoint[], date: string): number | null {
  const point = history.filter((p) => p.date <= date).at(-1);
  return point && Date.parse(date) - Date.parse(point.date) <= STALE_DAYS * DAY_MS ? point.close : null;
}

function averageRate(history: MarketPoint[], after: string, to: string): number | null {
  if (rateOn(history, after) === null || rateOn(history, to) === null) return null;
  const closes = history.filter((p) => p.date > after && p.date <= to).map((p) => p.close);
  return closes.length ? closes.reduce((sum, c) => sum + c, 0) / closes.length : null;
}

/** Throws when the currency cannot be settled, so dollars are never shown as rupees. */
export async function statementsInRupees<T extends { date: string; periodType: string }>(
  statements: T[],
  symbol: string,
  exchange: string | undefined,
  /** Money earned over a period, or held on its last day. */
  kind: "flow" | "balance",
  deps: RupeeDeps
): Promise<{ statements: T[]; converted: Converted }> {
  if (!statements.length) return { statements, converted: null };
  const ratios = await deps.getFinancialRatios(symbol, exchange);
  // It is {} only when Yahoo did not answer. An answer with no currency is a small company, which reports in rupees.
  if (!Object.keys(ratios).length) throw new Error("The currency of these figures could not be confirmed. Try again shortly.");
  const currency = ratios.financialCurrency ?? "INR";
  if (currency === "INR") return { statements, converted: null };

  const hasProfit = statements.some((s) => "netIncome" in s);
  const [labelled, info, income] = await Promise.all([
    deps.getFxRateToInr(currency),
    deps.getCompanyInfo(symbol, exchange),
    hasProfit ? statements : deps.getIncomeStatement(symbol, exchange),
  ]);
  const rate = statementRate({
    rate: labelled,
    profit: latestYearProfit(income),
    expectedProfit: info?.marketCap && ratios.peRatio ? info.marketCap / ratios.peRatio : null,
  });
  if (rate === null) throw new Error(`These figures are in ${currency} and could not be converted to rupees. Try again shortly.`);
  if (rate === 1) return { statements, converted: null };

  const oldest = Math.min(...statements.map((s) => Date.parse(s.date)));
  const ticker = `${currency}INR=X`;
  const history = (await deps.getMarketSeries([ticker], Math.ceil((Date.now() - oldest) / DAY_MS) + 400))[ticker] ?? [];
  let ownRates = true;
  const known = (own: number | null) => own ?? ((ownRates = false), rate);
  const converted = statements.map((s) => {
    const closing = known(rateOn(history, s.date));
    if (kind === "balance") return times(s, () => closing);
    const start = monthsBefore(s.date, s.periodType === "annual" ? 12 : 3);
    const average = known(averageRate(history, start, s.date));
    const opening = "beginningCashPosition" in s ? known(rateOn(history, start)) : average;
    return times(s, (key) => (key === "endCashPosition" ? closing : key === "beginningCashPosition" ? opening : average));
  });
  return { statements: converted, converted: { currency, rate, ownRates } };
}

/** Yahoo's cash flow, cash and debt totals follow its currency label, even where the statements do not. Left out when there is no exchange rate. */
export async function ratiosInRupees(ratios: StockRatios, getRate: RupeeDeps["getFxRateToInr"]): Promise<StockRatios> {
  const { financialCurrency: currency, freeCashflow, operatingCashflow, totalCash, totalDebt } = ratios;
  if (!currency || currency === "INR") return ratios;
  const rate = await getRate(currency);
  const money = (value?: number) => (value == null || rate === null ? undefined : value * rate);
  return {
    ...ratios, freeCashflow: money(freeCashflow), operatingCashflow: money(operatingCashflow), totalCash: money(totalCash), totalDebt: money(totalDebt),
    financialCurrency: "INR",
  };
}
