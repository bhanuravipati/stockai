/**
 * yfinance wrapper for Indian stocks (NSE/BSE).
 * Yahoo Finance uses .NS (NSE) and .BO (BSE) suffixes for Indian stocks.
 */

import { yearlyHistory, type Split } from "./company-history";
import YahooFinance from "yahoo-finance2";
import { PRICE_RANGES, type PriceRange } from "./price-range";
import { indexGrowth, isLender, MADE, priceMetrics, workedOut, yearlyMetrics, type MonthBar, type YearlyMetrics, type YearRow } from "./company-metrics";
import { flowsOf } from "./money-flow";
import { latestYearProfit, statementRate } from "./money";
import { PEER_COLUMNS } from "./peer-columns";
import { applyGaps, splitGaps, type SplitEvent, type SplitGap } from "./price-splits";
import { prisma } from "./db";
import { INDUSTRY_SECTORS } from "./industry-sectors";
import { normalizeCompanyName, type MarketRow } from "./listings";
import { closeMissed, lastClose } from "./market-clock";
import { lastQuarters, quarterMetrics, trendMetrics, yearMove, type RecentMetrics } from "./recent-metrics";
import type { ScreenerMetric } from "./generated/prisma/client";

export { PRICE_RANGES, type PriceRange };

// The library sends 4 requests at a time unless told otherwise, and the wait in its line counts towards the timeout below.
// The refresher uses 12 at most (lib/screener-universe.ts), so a visitor never stands behind it.
const yahooFinance = new YahooFinance({ queue: { concurrency: 16 } });

// Cache symbols for 1 hour to reduce API calls
const symbolCache = new Map<string, number>();
const CACHE_TTL = 60 * 60 * 1000;

// No Yahoo Finance call in this file had a timeout before — a stalled
// (not erroring, just hanging) upstream response would hang the request
// indefinitely. `AbortSignal.timeout()` must be created fresh per call
// (a signal fires once, permanently, after its window) — `withTimeout()`
// is a function for exactly that reason, never a shared constant.
const YAHOO_TIMEOUT_MS = 8000;
function withTimeout(): { fetchOptions: { signal: AbortSignal } } {
  return { fetchOptions: { signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS) } };
}

/**
 * Retries `fn` once after a short delay on a transient failure. Skips retrying
 * our own timeout aborts — retrying a call that just took the full 8s to
 * time out would double the wait for a request that's already failing slowly,
 * which is worse for a customer than failing fast. A network blip or a
 * stale-crumb 4xx (which self-heals: the crumb gets invalidated before the
 * throw, so the retried call picks up a fresh one) both fail fast, so one
 * quick retry is cheap insurance against silently dropping a result.
 */
async function withRetry<T>(fn: () => Promise<T>, delayMs = 300): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return fn();
  }
}

export interface StockQuote {
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  dayHigh?: number;
  dayLow?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  volume?: number;
  marketCap?: number;
  currency?: string;
}

export interface StockHistory {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

// Intraday ranges plot several points per day, so the chart needs the full
// timestamp (not just the date) to place/format them correctly.
const INTRADAY_RANGES: PriceRange[] = ["1D", "1W"];

const RANGE_CONFIG: Record<
  PriceRange,
  { periodStart: (now: Date) => Date; interval: "5m" | "30m" | "1d" | "1wk" | "1mo" }
> = {
  "1D": { periodStart: (now) => addDays(now, -5), interval: "5m" },
  "1W": { periodStart: (now) => addDays(now, -7), interval: "30m" },
  "1M": { periodStart: (now) => addMonths(now, -1), interval: "1d" },
  "6M": { periodStart: (now) => addMonths(now, -6), interval: "1d" },
  "1Y": { periodStart: (now) => addMonths(now, -12), interval: "1d" },
  "3Y": { periodStart: (now) => addMonths(now, -36), interval: "1d" },
  "5Y": { periodStart: (now) => addMonths(now, -60), interval: "1wk" },
  "10Y": { periodStart: (now) => addMonths(now, -120), interval: "1wk" },
  // Yahoo clamps period1 to whatever history actually exists for the
  // symbol, so a fixed far-past date is enough to get the full series.
  MAX: { periodStart: () => new Date("1990-01-01"), interval: "1mo" },
};

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

/**
 * Get the Yahoo Finance ticker symbol for an Indian stock.
 * Uses exchange to construct the suffix, defaults to NSE (.NS).
 * Handles symbols that already have exchange suffixes.
 */
export function getYahooTicker(
  symbol: string,
  exchange?: string
): string {
  // If symbol already has a suffix (.NS, .BO), return as-is
  if (symbol.includes(".")) {
    return symbol;
  }

  // Use exchange to determine suffix, default to NSE (.NS)
  if (exchange?.toUpperCase() === "BSE" || exchange?.toUpperCase() === "BO") {
    return `${symbol}.BO`;
  }
  return `${symbol}.NS`;
}

/**
 * Fetch current stock quote for an Indian company.
 */
export async function getQuote(symbol: string, exchange?: string): Promise<StockQuote | null> {
  try {
    const ticker = getYahooTicker(symbol, exchange);

    const quote = await withRetry(() => yahooFinance.quote(ticker, {}, withTimeout()));

    if (!quote || quote.regularMarketPrice == null) {
      return null;
    }

    return {
      symbol: symbol,
      price: Math.round(quote.regularMarketPrice * 100) / 100,
      change: quote.regularMarketChange ?? 0,
      changePercent: quote.regularMarketChangePercent ?? 0,
      dayHigh: quote.regularMarketDayHigh,
      dayLow: quote.regularMarketDayLow,
      fiftyTwoWeekHigh: quote.fiftyTwoWeekHigh,
      fiftyTwoWeekLow: quote.fiftyTwoWeekLow,
      volume: quote.volume,
      marketCap: quote.marketCap,
      currency: quote.currency,
    };
  } catch (error) {
    console.error(`Error fetching quote for ${symbol}:`, error);
    return null;
  }
}

interface RawBar {
  date: Date;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  volume?: number | null;
}

/** Daily bars, oldest first. Yahoo sometimes leaves the newest day's close blank; only that day is dropped. */
export function completeBars(bars: RawBar[]): StockHistory[] {
  const round = (n: number) => Math.round(n * 100) / 100;
  return bars
    .flatMap(({ date, open, high, low, close, volume }) =>
      open == null || high == null || low == null || close == null
        ? []
        : [{ date: new Date(date).toISOString().split("T")[0], open: round(open), high: round(high), low: round(low), close: round(close), volume: volume ?? undefined }]
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** The newest day's blank close, filled from the last price when Yahoo sends that price for the same day. */
export function withLastPrice(bars: RawBar[], meta?: { regularMarketPrice?: number; regularMarketTime?: Date | number }): RawBar[] {
  const newest = bars.at(-1);
  const { regularMarketPrice: price, regularMarketTime: time } = meta ?? {};
  if (!newest || newest.close != null || !price || !time || newest.open == null || newest.high == null || newest.low == null) return bars;
  const day = (at: Date | number) => new Date(typeof at === "number" ? at * 1000 : at).toISOString().slice(0, 10);
  if (day(newest.date) !== day(time)) return bars;
  return [...bars.slice(0, -1), { ...newest, close: price, high: Math.max(newest.high, price), low: Math.min(newest.low, price) }];
}

/**
 * Daily prices (OHLCV) of the last `days` days. `newest` also keeps a last day whose close Yahoo has not filled in yet.
 */
export async function getPriceHistory(
  symbol: string,
  days: number = 365,
  exchange?: string,
  { newest = false }: { newest?: boolean } = {}
): Promise<StockHistory[]> {
  try {
    const ticker = getYahooTicker(symbol, exchange);

    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(endDate.getDate() - days);

    // Not historical(): it throws the whole series away when a single day has a blank.
    const result = await withRetry(() =>
      yahooFinance.chart(
        ticker,
        {
          period1: startDate,
          period2: endDate,
          interval: "1d",
        },
        withTimeout()
      )
    );

    const quotes = result?.quotes ?? [];
    const bars = completeBars(newest ? withLastPrice(quotes, result?.meta) : quotes);
    return applyGaps(bars, splitGaps(bars, result?.events?.splits ?? []));
  } catch (error) {
    console.error(`Error fetching price history for ${symbol}:`, error);
    return [];
  }
}

/** Share splits recorded after `since`. Throws when Yahoo does not answer: no answer is not "no split". */
export async function getSplits(symbol: string, exchange: string, since: string): Promise<SplitEvent[]> {
  const result = await withRetry(() =>
    yahooFinance.chart(getYahooTicker(symbol, exchange), { period1: since, period2: new Date(), interval: "1d" }, withTimeout())
  );
  return result?.events?.splits ?? [];
}

/** The gaps in a weekly or monthly series, looked up in daily prices, as a month's own move would blur them. */
async function gapsFromDaily(ticker: string, bars: StockHistory[], splits: SplitEvent[]): Promise<SplitGap[]> {
  const years = new Set(splits.map((s) => new Date(s.date).getUTCFullYear()));
  // A split that was applied leaves no jump, so most companies need no second request.
  const jumps = bars.filter((b, i) => {
    const move = i ? bars[i - 1].close / b.close : 1;
    return (move > 1.3 || move < 0.77) && (years.has(Number(b.date.slice(0, 4))) || years.has(Number(b.date.slice(0, 4)) + 1));
  });
  if (!jumps.length) return [];
  const result = await withRetry(() =>
    yahooFinance.chart(ticker, { period1: addDays(new Date(jumps[0].date), -45), period2: new Date(), interval: "1d" }, withTimeout())
  );
  return splitGaps(completeBars(result?.quotes ?? []), splits);
}

/**
 * Fetch historical price data (OHLCV) for a named range (1D through MAX),
 * used by the timeframe selector on the price chart. Intraday ranges
 * (1D/1W) return one point per bar with a full timestamp; everything else
 * returns one point per calendar day/week/month.
 */
export async function getPriceHistoryRange(
  symbol: string,
  range: PriceRange,
  exchange?: string
): Promise<StockHistory[]> {
  try {
    const ticker = getYahooTicker(symbol, exchange);
    const { periodStart, interval } = RANGE_CONFIG[range];
    const isIntraday = INTRADAY_RANGES.includes(range);

    const result = await withRetry(() =>
      yahooFinance.chart(
        ticker,
        {
          period1: periodStart(new Date()),
          period2: new Date(),
          interval,
        },
        withTimeout()
      )
    );

    let bars = (result?.quotes || []).filter(
      (bar): bar is typeof bar & { open: number; high: number; low: number; close: number } =>
        bar.open != null && bar.high != null && bar.low != null && bar.close != null
    );

    // "1D" fetches a few days of 5m bars (Yahoo/NSE intraday history is
    // patchy right at the edges) so we can reliably find the latest
    // session, then trim down to just that one trading day.
    if (range === "1D" && bars.length > 0) {
      const lastDay = new Date(bars[bars.length - 1].date).toDateString();
      bars = bars.filter((bar) => new Date(bar.date).toDateString() === lastDay);
    }

    const history = bars
      .map((bar) => ({
        date: isIntraday ? new Date(bar.date).toISOString() : new Date(bar.date).toISOString().split("T")[0],
        open: Math.round(bar.open * 100) / 100,
        high: Math.round(bar.high * 100) / 100,
        low: Math.round(bar.low * 100) / 100,
        close: Math.round(bar.close * 100) / 100,
        volume: bar.volume ?? undefined,
      }))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    const splits = result?.events?.splits ?? [];
    if (isIntraday || !splits.length) return history;
    return applyGaps(history, interval === "1d" ? splitGaps(history, splits) : await gapsFromDaily(ticker, history, splits));
  } catch (error) {
    console.error(`Error fetching ${range} price history for ${symbol}:`, error);
    return [];
  }
}

export interface MarketPoint {
  date: string;
  close: number;
}

/** Daily closes for index, currency and commodity tickers, used as given. A ticker that fails is null. */
export async function getMarketSeries(tickers: string[], days: number): Promise<Record<string, MarketPoint[] | null>> {
  const now = new Date();
  const series = await Promise.all(
    tickers.map(async (ticker) => {
      try {
        const result = await withRetry(() =>
          yahooFinance.chart(ticker, { period1: addDays(now, -days), period2: now, interval: "1d" }, withTimeout())
        );
        const points = (result?.quotes ?? [])
          .filter((bar) => bar.close != null)
          .map((bar) => ({ date: new Date(bar.date).toISOString().slice(0, 10), close: bar.close as number }));
        return points.length ? applyGaps(points, splitGaps(points, result?.events?.splits ?? [])) : null;
      } catch (error) {
        console.error(`Error fetching market series ${ticker}:`, error);
        return null;
      }
    })
  );
  return Object.fromEntries(tickers.map((ticker, i) => [ticker, series[i]]));
}

export interface PriceCagr {
  oneYear?: number;
  threeYear?: number;
  fiveYear?: number;
  tenYear?: number;
  lifetime?: number;
}

const CAGR_LOOKBACKS: { key: keyof PriceCagr; years: number }[] = [
  { key: "oneYear", years: 1 },
  { key: "threeYear", years: 3 },
  { key: "fiveYear", years: 5 },
  { key: "tenYear", years: 10 },
];

const MS_PER_YEAR = 365.25 * 24 * 60 * 60 * 1000;

/**
 * Annualized price CAGR (%) for 1/3/5/10-year lookbacks plus lifetime
 * (since the earliest available bar), derived from a single MAX-range
 * (monthly) history fetch. A lookback is omitted rather than guessed when
 * the symbol's history doesn't reach back that far.
 */
export async function getPriceCagr(symbol: string, exchange?: string): Promise<PriceCagr> {
  try {
    const bars = await getPriceHistoryRange(symbol, "MAX", exchange);
    if (bars.length < 2) return {};

    const last = bars[bars.length - 1];
    const first = bars[0];
    const lastMs = new Date(last.date).getTime();
    const firstMs = new Date(first.date).getTime();
    const cagr: PriceCagr = {};

    for (const { key, years } of CAGR_LOOKBACKS) {
      const targetMs = lastMs - years * MS_PER_YEAR;
      if (firstMs > targetMs) continue; // history doesn't reach this far back

      let closest = bars[0];
      let closestDiff = Math.abs(new Date(closest.date).getTime() - targetMs);
      for (const bar of bars) {
        const diff = Math.abs(new Date(bar.date).getTime() - targetMs);
        if (diff < closestDiff) {
          closest = bar;
          closestDiff = diff;
        }
      }

      const actualYears = (lastMs - new Date(closest.date).getTime()) / MS_PER_YEAR;
      if (actualYears < 0.5 || closest.close <= 0) continue;

      cagr[key] = (Math.pow(last.close / closest.close, 1 / actualYears) - 1) * 100;
    }

    const lifetimeYears = (lastMs - firstMs) / MS_PER_YEAR;
    if (lifetimeYears >= 0.5 && first.close > 0) {
      cagr.lifetime = (Math.pow(last.close / first.close, 1 / lifetimeYears) - 1) * 100;
    }

    return cagr;
  } catch (error) {
    console.error(`Error computing price CAGR for ${symbol}:`, error);
    return {};
  }
}

/**
 * Fetch financial summary for a stock.
 *
 * Sector/industry/website/description live in the `summaryProfile`
 * quoteSummary module, not in `quote()` — the plain quote endpoint doesn't
 * carry them, so this previously always returned undefined for those fields.
 */
export async function getCompanyInfo(symbol: string, exchange?: string) {
  try {
    const ticker = getYahooTicker(symbol, exchange);

    const [quote, summary] = await Promise.all([
      withRetry(() => yahooFinance.quote(ticker, {}, withTimeout())),
      withRetry(() =>
        yahooFinance
          .quoteSummary(ticker, { modules: ["summaryProfile"] }, withTimeout())
          .catch(() => null)
      ),
    ]);

    return {
      name: quote.longName || quote.shortName,
      sector: summary?.summaryProfile?.sector,
      industry: summary?.summaryProfile?.industry,
      website: summary?.summaryProfile?.website,
      description: summary?.summaryProfile?.longBusinessSummary,
      marketCap: quote.marketCap,
      fiftyDayAverage: quote.fiftyDayAverage,
      twoHundredDayAverage: quote.twoHundredDayAverage,
    };
  } catch (error) {
    console.error(`Error fetching company info for ${symbol}:`, error);
    return null;
  }
}

export interface SearchResult {
  symbol: string;
  name: string;
  exchange?: string;
  type?: string;
}

/**
 * Returns true if the Yahoo Finance symbol is listed on NSE (.NS) or BSE (.BO).
 * Used to filter out non-Indian exchange results so we don't waste calls on them.
 */
function isNseOrBseSymbol(symbol?: string): boolean {
  if (!symbol) return false;
  const upper = symbol.toUpperCase();
  return upper.endsWith(".NS") || upper.endsWith(".BO");
}

/**
 * Search for stocks using Yahoo Finance API.
 * Restricted to NSE/BSE-listed symbols (.NS / .BO suffixes).
 */
export async function searchStocks(query: string): Promise<SearchResult[]> {
  try {
    const results = await withRetry(() => yahooFinance.search(query, {}, withTimeout()));

    if (!results || !results.quotes) {
      return [];
    }

    return results.quotes
      .filter((quote: any) => quote.symbol && quote.shortname && isNseOrBseSymbol(quote.symbol))
      .map((quote: any) => ({
        symbol: quote.symbol,
        name: quote.shortname || quote.longname || '',
        exchange: quote.exchDisp,
        type: quote.typeDisp,
      }))
      .slice(0, 10);
  } catch (error) {
    console.error(`Error searching for ${query}:`, error);
    return [];
  }
}

export interface FinancialStatement {
  date: string;
  revenue?: number;
  netIncome?: number;
  grossProfit?: number;
  operatingIncome?: number;
  totalAssets?: number;
  totalLiabilities?: number;
  stockholdersEquity?: number;
}

export interface IncomeStatementPeriod {
  date: string;
  periodType: "annual" | "quarterly";
  // Core metrics (already shown in UI)
  revenue?: number;
  /** Yahoo's only top line for Indian companies. For lenders it is already after interest cost. */
  operatingRevenue?: number;
  grossProfit?: number;
  operatingIncome?: number;
  netIncome?: number;
  // Additional metrics available from Yahoo Finance
  costOfRevenue?: number;
  operatingExpense?: number;
  sellingGeneralAndAdministration?: number;
  ebitda?: number;
  ebit?: number;
  normalizedEbitda?: number;
  normalizedIncome?: number;
  interestIncome?: number;
  interestExpense?: number;
  netInterestIncome?: number;
  taxProvision?: number;
  pretaxIncome?: number;
  taxRateForCalcs?: number;
  dilutedEps?: number;
  basicEps?: number;
  dilutedAverageShares?: number;
  basicAverageShares?: number;
  totalUnusualItems?: number;
  totalExpenses?: number;
  netIncomeCommonStockholders?: number;
}

/** Lenders and insurers: Yahoo gives net interest income and never a cost of revenue. Judged over every period. */
export function reportsNetRevenue(rows: Pick<IncomeStatementPeriod, "netInterestIncome" | "costOfRevenue" | "grossProfit">[]): boolean {
  return (
    rows.some((r) => r.netInterestIncome != null) && !rows.some((r) => r.costOfRevenue != null || r.grossProfit != null)
  );
}

/**
 * Yahoo no longer sends `totalRevenue` for Indian companies, only `operatingRevenue`. The two mean the same except for
 * lenders, whose figure is after interest cost; theirs stays out of `revenue` so it is never read as gross sales.
 */
export function fillRevenue(rows: IncomeStatementPeriod[]): IncomeStatementPeriod[] {
  if (reportsNetRevenue(rows)) return rows;
  return rows.map((r) => ({ ...r, revenue: r.revenue ?? r.operatingRevenue }));
}

/**
 * Fetch income statement history (annual + quarterly) live from Yahoo Finance.
 *
 * Uses `fundamentalsTimeSeries` rather than the legacy `quoteSummary`
 * incomeStatementHistory* submodules — Yahoo has provided almost no data
 * through those submodules since Nov 2024.
 */
export async function getIncomeStatement(
  symbol: string,
  exchange?: string
): Promise<IncomeStatementPeriod[]> {
  try {
    const ticker = getYahooTicker(symbol, exchange);
    const [annual, quarterly] = await Promise.all([
      withRetry(() =>
        yahooFinance.fundamentalsTimeSeries(
          ticker,
          { period1: "2015-01-01", type: "annual", module: "financials" },
          withTimeout()
        )
      ),
      withRetry(() =>
        yahooFinance.fundamentalsTimeSeries(
          ticker,
          { period1: "2015-01-01", type: "quarterly", module: "financials" },
          withTimeout()
        )
      ),
    ]);

    const byPeriod = new Map<string, IncomeStatementPeriod>();
    // The year and its last quarter end on the same day and are both kept.
    const tagged = [
      ...(annual as any[]).map((el) => ({ el, periodType: "annual" as const })),
      ...(quarterly as any[]).map((el) => ({ el, periodType: "quarterly" as const })),
    ];
    for (const { el, periodType } of tagged) {
      if (!el.date) continue;
      const date = new Date(el.date).toISOString().split("T")[0];
      const key = `${date} ${periodType}`;
      if (byPeriod.has(key)) continue;
      byPeriod.set(key, {
        date,
        periodType,
        revenue: el.totalRevenue ?? undefined,
        operatingRevenue: el.operatingRevenue ?? undefined,
        grossProfit: el.grossProfit ?? undefined,
        operatingIncome: el.operatingIncome ?? undefined,
        netIncome: el.netIncome ?? undefined,
        costOfRevenue: el.costOfRevenue ?? undefined,
        operatingExpense: el.operatingExpense ?? undefined,
        sellingGeneralAndAdministration: el.sellingGeneralAndAdministration ?? undefined,
        ebitda: el.EBITDA ?? undefined,
        ebit: el.EBIT ?? undefined,
        normalizedEbitda: el.normalizedEBITDA ?? undefined,
        normalizedIncome: el.normalizedIncome ?? undefined,
        interestIncome: el.interestIncome ?? undefined,
        interestExpense: el.interestExpense ?? undefined,
        netInterestIncome: el.netInterestIncome ?? undefined,
        taxProvision: el.taxProvision ?? undefined,
        pretaxIncome: el.pretaxIncome ?? undefined,
        taxRateForCalcs: el.taxRateForCalcs ?? undefined,
        dilutedEps: el.dilutedEPS ?? undefined,
        basicEps: el.basicEPS ?? undefined,
        dilutedAverageShares: el.dilutedAverageShares ?? undefined,
        basicAverageShares: el.basicAverageShares ?? undefined,
        totalUnusualItems: el.totalUnusualItems ?? undefined,
        totalExpenses: el.totalExpenses ?? undefined,
        netIncomeCommonStockholders: el.netIncomeCommonStockholders ?? undefined,
      });
    }

    return fillRevenue([...byPeriod.values()]).sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  } catch (error) {
    console.error(`Error fetching income statement for ${symbol}:`, error);
    return [];
  }
}

export interface BalanceSheetPeriod {
  date: string;
  periodType: "annual" | "quarterly";
  // Core metrics (already shown in UI)
  totalAssets?: number;
  totalLiabilities?: number;
  stockholdersEquity?: number;
  /** Shares at that year end. Yahoo adjusts them for later splits, as it does prices. */
  sharesOutstanding?: number;
  // Additional metrics available from Yahoo Finance
  currentAssets?: number;
  cashAndCashEquivalents?: number;
  inventory?: number;
  accountsReceivable?: number;
  netPPE?: number;
  totalNonCurrentAssets?: number;
  currentLiabilities?: number;
  accountsPayable?: number;
  longTermDebt?: number;
  totalDebt?: number;
  totalNonCurrentLiabilities?: number;
  retainedEarnings?: number;
  commonStockEquity?: number;
  workingCapital?: number;
  netDebt?: number;
  tangibleBookValue?: number;
  investedCapital?: number;
  totalCapitalization?: number;
  minorityInterest?: number;
}

/**
 * Fetch balance sheet history (annual + quarterly) live from Yahoo Finance.
 *
 * Uses `fundamentalsTimeSeries` rather than the legacy `quoteSummary`
 * balanceSheetHistory* submodules — Yahoo has provided almost no data
 * through those submodules since Nov 2024.
 */
export async function getBalanceSheet(
  symbol: string,
  exchange?: string
): Promise<BalanceSheetPeriod[]> {
  try {
    const ticker = getYahooTicker(symbol, exchange);
    const [annual, quarterly] = await Promise.all([
      withRetry(() =>
        yahooFinance.fundamentalsTimeSeries(
          ticker,
          { period1: "2015-01-01", type: "annual", module: "balance-sheet" },
          withTimeout()
        )
      ),
      withRetry(() =>
        yahooFinance.fundamentalsTimeSeries(
          ticker,
          { period1: "2015-01-01", type: "quarterly", module: "balance-sheet" },
          withTimeout()
        )
      ),
    ]);

    const byPeriod = new Map<string, BalanceSheetPeriod>();
    // The year and its last quarter end on the same day and are both kept.
    const tagged = [
      ...(annual as any[]).map((stmt) => ({ stmt, periodType: "annual" as const })),
      ...(quarterly as any[]).map((stmt) => ({ stmt, periodType: "quarterly" as const })),
    ];
    for (const { stmt, periodType } of tagged) {
      if (!stmt.date) continue;
      const date = new Date(stmt.date).toISOString().split("T")[0];
      const key = `${date} ${periodType}`;
      if (byPeriod.has(key)) continue;
      byPeriod.set(key, {
        date,
        periodType,
        totalAssets: stmt.totalAssets ?? undefined,
        totalLiabilities: stmt.totalLiabilitiesNetMinorityInterest ?? undefined,
        stockholdersEquity: stmt.stockholdersEquity ?? undefined,
        sharesOutstanding: stmt.ordinarySharesNumber ?? stmt.shareIssued ?? undefined,
        currentAssets: stmt.currentAssets ?? undefined,
        cashAndCashEquivalents: stmt.cashAndCashEquivalents ?? undefined,
        inventory: stmt.inventory ?? undefined,
        accountsReceivable: stmt.accountsReceivable ?? undefined,
        netPPE: stmt.netPPE ?? undefined,
        totalNonCurrentAssets: stmt.totalNonCurrentAssets ?? undefined,
        currentLiabilities: stmt.currentLiabilities ?? undefined,
        accountsPayable: stmt.accountsPayable ?? undefined,
        longTermDebt: stmt.longTermDebt ?? undefined,
        totalDebt: stmt.totalDebt ?? undefined,
        totalNonCurrentLiabilities: stmt.totalNonCurrentLiabilitiesNetMinorityInterest ?? undefined,
        retainedEarnings: stmt.retainedEarnings ?? undefined,
        commonStockEquity: stmt.commonStockEquity ?? undefined,
        workingCapital: stmt.workingCapital ?? undefined,
        netDebt: stmt.netDebt ?? undefined,
        tangibleBookValue: stmt.tangibleBookValue ?? undefined,
        investedCapital: stmt.investedCapital ?? undefined,
        totalCapitalization: stmt.totalCapitalization ?? undefined,
        minorityInterest: stmt.minorityInterest ?? undefined,
      });
    }

    return [...byPeriod.values()].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  } catch (error) {
    console.error(`Error fetching balance sheet for ${symbol}:`, error);
    return [];
  }
}

export interface CashFlowPeriod {
  date: string;
  periodType: "annual" | "quarterly";
  operatingCashFlow?: number;
  investingCashFlow?: number;
  financingCashFlow?: number;
  freeCashFlow?: number;
  capitalExpenditure?: number;
  endCashPosition?: number;
  beginningCashPosition?: number;
  changesInCash?: number;
  repurchaseOfCapitalStock?: number;
  issuanceOfCapitalStock?: number;
  cashDividendsPaid?: number;
  repaymentOfDebt?: number;
  issuanceOfDebt?: number;
  depreciationAndAmortization?: number;
  stockBasedCompensation?: number;
  changeInWorkingCapital?: number;
  interestPaidSupplementalData?: number;
  incomeTaxPaidSupplementalData?: number;
}

/**
 * Fetch cash flow statement history (annual + quarterly) live from Yahoo Finance.
 *
 * Uses `fundamentalsTimeSeries` rather than the legacy `quoteSummary`
 * cashflowStatementHistory* submodules — Yahoo has provided almost no data
 * through those submodules since Nov 2024.
 */
export async function getCashFlow(
  symbol: string,
  exchange?: string
): Promise<CashFlowPeriod[]> {
  try {
    const ticker = getYahooTicker(symbol, exchange);
    const [annual, quarterly] = await Promise.all([
      withRetry(() =>
        yahooFinance.fundamentalsTimeSeries(
          ticker,
          { period1: "2015-01-01", type: "annual", module: "cash-flow" },
          withTimeout()
        )
      ),
      withRetry(() =>
        yahooFinance.fundamentalsTimeSeries(
          ticker,
          { period1: "2015-01-01", type: "quarterly", module: "cash-flow" },
          withTimeout()
        )
      ),
    ]);

    const byPeriod = new Map<string, CashFlowPeriod>();
    // The year and its last quarter end on the same day and are both kept.
    const tagged = [
      ...(annual as any[]).map((stmt) => ({ stmt, periodType: "annual" as const })),
      ...(quarterly as any[]).map((stmt) => ({ stmt, periodType: "quarterly" as const })),
    ];
    for (const { stmt, periodType } of tagged) {
      if (!stmt.date) continue;
      const date = new Date(stmt.date).toISOString().split("T")[0];
      const key = `${date} ${periodType}`;
      if (byPeriod.has(key)) continue;
      byPeriod.set(key, {
        date,
        periodType,
        operatingCashFlow: stmt.operatingCashFlow ?? undefined,
        investingCashFlow: stmt.investingCashFlow ?? undefined,
        financingCashFlow: stmt.financingCashFlow ?? undefined,
        freeCashFlow: stmt.freeCashFlow ?? undefined,
        capitalExpenditure: stmt.capitalExpenditure ?? undefined,
        endCashPosition: stmt.endCashPosition ?? undefined,
        beginningCashPosition: stmt.beginningCashPosition ?? undefined,
        changesInCash: stmt.changesInCash ?? undefined,
        repurchaseOfCapitalStock: stmt.repurchaseOfCapitalStock ?? undefined,
        issuanceOfCapitalStock: stmt.issuanceOfCapitalStock ?? undefined,
        cashDividendsPaid: stmt.cashDividendsPaid ?? undefined,
        repaymentOfDebt: stmt.repaymentOfDebt ?? undefined,
        issuanceOfDebt: stmt.issuanceOfDebt ?? undefined,
        depreciationAndAmortization: stmt.depreciationAndAmortization ?? undefined,
        stockBasedCompensation: stmt.stockBasedCompensation ?? undefined,
        changeInWorkingCapital: stmt.changeInWorkingCapital ?? undefined,
        interestPaidSupplementalData: stmt.interestPaidSupplementalData ?? undefined,
        incomeTaxPaidSupplementalData: stmt.incomeTaxPaidSupplementalData ?? undefined,
      });
    }

    return [...byPeriod.values()].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  } catch (error) {
    console.error(`Error fetching cash flow for ${symbol}:`, error);
    return [];
  }
}

export interface CompanyNewsArticle {
  title: string;
  link: string;
  source: string;
  publishedAt: string;
  summary?: string;
}

/**
 * Fetch recent news articles for a stock live from Yahoo Finance.
 *
 * Yahoo's search-news endpoint has degraded to mostly returning generic
 * trending stories regardless of query (verified empirically — even
 * large-cap NSE tickers return zero query-relevant results), so results
 * are filtered down to articles Yahoo explicitly tags with this ticker via
 * `relatedTickers`. This means the array is frequently empty; callers
 * should treat that the same as "no news available" rather than an error.
 */
export async function getCompanyNews(
  symbol: string,
  exchange?: string,
  limit: number = 15
): Promise<CompanyNewsArticle[]> {
  try {
    const ticker = getYahooTicker(symbol, exchange);
    const results = await withRetry(() =>
      yahooFinance.search(ticker, { newsCount: limit, quotesCount: 1 }, withTimeout())
    );

    if (!results?.news) {
      return [];
    }

    return results.news
      .filter(
        (article: any) =>
          article.title && article.link && article.relatedTickers?.includes(ticker)
      )
      .slice(0, limit)
      .map((article: any) => ({
        title: article.title,
        link: article.link,
        source: article.publisher || "Yahoo Finance",
        publishedAt: new Date(article.providerPublishTime).toISOString(),
      }));
  } catch (error) {
    console.error(`Error fetching news for ${symbol}:`, error);
    return [];
  }
}

/** Yahoo news found by a free-text query, such as a company's name, for symbols whose ticker search finds none. */
export async function searchNews(query: string, limit: number = 10): Promise<CompanyNewsArticle[]> {
  try {
    const results = await withRetry(() => yahooFinance.search(query, { newsCount: limit, quotesCount: 0 }, withTimeout()));
    return (results?.news ?? [])
      .filter((article) => article.title && article.link)
      .slice(0, limit)
      .map((article) => ({
        title: article.title,
        link: article.link,
        source: article.publisher || "Yahoo Finance",
        publishedAt: new Date(article.providerPublishTime).toISOString(),
      }));
  } catch (error) {
    console.error(`Error searching news for ${query}:`, error);
    return [];
  }
}

export interface StockRatios {
  // Valuation & leverage
  peRatio?: number;
  priceToBook?: number;
  pegRatio?: number;
  beta?: number;
  debtToEquity?: number;
  roe?: number;
  roa?: number;
  currentRatio?: number;
  quickRatio?: number;
  profitMargin?: number;
  operatingMargin?: number;
  // Analyst estimates
  targetHighPrice?: number;
  targetLowPrice?: number;
  targetMeanPrice?: number;
  recommendationKey?: string;
  recommendationMean?: number;
  numberOfAnalystOpinions?: number;
  // Dividends
  dividendRate?: number;
  dividendYield?: number;
  payoutRatio?: number;
  exDividendDate?: string;
  // Growth
  earningsGrowth?: number;
  earningsQuarterlyGrowth?: number;
  revenueGrowth?: number;
  // Cash flow & balance sheet
  freeCashflow?: number;
  operatingCashflow?: number;
  totalCash?: number;
  totalDebt?: number;
  /** Currency of the money figures; not always INR (Infosys reports in USD). */
  financialCurrency?: string;
}

/**
 * Fetch financial ratios, analyst estimates, dividend and growth/cash-flow
 * data for a stock in a single call.
 *
 * These all live in the `financialData` / `defaultKeyStatistics` /
 * `summaryDetail` quoteSummary modules — the plain `quote()` endpoint used
 * previously doesn't carry them, so most fields here (everything but P/E
 * and price-to-book) used to always come back undefined.
 */
export async function getFinancialRatios(
  symbol: string,
  exchange?: string
): Promise<StockRatios> {
  try {
    const ticker = getYahooTicker(symbol, exchange);
    const summary = await withRetry(() =>
      yahooFinance.quoteSummary(
        ticker,
        { modules: ["financialData", "defaultKeyStatistics", "summaryDetail"] },
        withTimeout()
      )
    );
    const fd = summary.financialData;
    const ks = summary.defaultKeyStatistics;
    const sd = summary.summaryDetail;

    return {
      peRatio: sd?.trailingPE,
      priceToBook: ks?.priceToBook,
      pegRatio: ks?.pegRatio,
      beta: ks?.beta,
      debtToEquity: fd?.debtToEquity,
      roe: fd?.returnOnEquity,
      roa: fd?.returnOnAssets,
      currentRatio: fd?.currentRatio,
      quickRatio: fd?.quickRatio,
      profitMargin: fd?.profitMargins,
      operatingMargin: fd?.operatingMargins,
      targetHighPrice: fd?.targetHighPrice,
      targetLowPrice: fd?.targetLowPrice,
      targetMeanPrice: fd?.targetMeanPrice,
      recommendationKey: fd?.recommendationKey,
      recommendationMean: fd?.recommendationMean,
      numberOfAnalystOpinions: fd?.numberOfAnalystOpinions,
      dividendRate: sd?.dividendRate,
      dividendYield: sd?.dividendYield,
      payoutRatio: sd?.payoutRatio,
      exDividendDate: sd?.exDividendDate
        ? new Date(sd.exDividendDate).toISOString().split("T")[0]
        : undefined,
      earningsGrowth: fd?.earningsGrowth,
      earningsQuarterlyGrowth: ks?.earningsQuarterlyGrowth,
      revenueGrowth: fd?.revenueGrowth,
      freeCashflow: fd?.freeCashflow,
      operatingCashflow: fd?.operatingCashflow,
      totalCash: fd?.totalCash,
      totalDebt: fd?.totalDebt,
      /** The currency of the money figures above; not always INR (Infosys reports in USD). */
      financialCurrency: fd?.financialCurrency ?? undefined,
    };
  } catch (error) {
    console.error(`Error fetching ratios for ${symbol}:`, error);
    return {};
  }
}

export interface Ownership {
  /** Yahoo's insider holding; for Indian companies this is mostly the promoter group. A fraction. */
  insidersPercentHeld?: number;
  institutionsPercentHeld?: number;
  institutionsCount?: number;
}

/** Who holds the shares, from Yahoo's majorHoldersBreakdown. Null when Yahoo has nothing. */
export async function getOwnership(symbol: string, exchange?: string): Promise<Ownership | null> {
  try {
    const ticker = getYahooTicker(symbol, exchange);
    const summary = await withRetry(() =>
      yahooFinance.quoteSummary(ticker, { modules: ["majorHoldersBreakdown"] }, withTimeout())
    );
    const m = summary?.majorHoldersBreakdown;
    if (!m) return null;
    return {
      insidersPercentHeld: m.insidersPercentHeld ?? undefined,
      institutionsPercentHeld: m.institutionsPercentHeld ?? undefined,
      institutionsCount: m.institutionsCount ?? undefined,
    };
  } catch (error) {
    console.error(`Error fetching ownership for ${symbol}:`, error);
    return null;
  }
}

export interface NewsArticle {
  title: string;
  link: string;
  source: string;
  publishedAt: string;
  summary?: string;
}


export interface PeerMetrics {
  symbol: string;
  name: string;
  isCurrent?: boolean;
  // From our newest saved report, only when a screen asks (lib/picks/report-metrics.ts)
  confidenceScore?: number;
  /** Fair price over today's price, less 1. */
  fairPriceGap?: number;
  reportedAt?: string;
  // Price & size
  price?: number;
  changePercent?: number;
  marketCap?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  // Valuation
  peRatio?: number;
  forwardPE?: number;
  priceToBook?: number;
  pegRatio?: number;
  priceToSales?: number;
  enterpriseValue?: number;
  evToEbitda?: number;
  evToRevenue?: number;
  beta?: number;
  // Profitability
  roe?: number;
  roa?: number;
  netMargin?: number;
  grossMargin?: number;
  operatingMargin?: number;
  ebitdaMargin?: number;
  // P&L essentials (already in the same quoteSummary call, no extra fetch)
  revenue?: number;
  grossProfit?: number;
  ebitda?: number;
  netIncome?: number;
  trailingEps?: number;
  forwardEps?: number;
  // Balance sheet essentials
  totalCash?: number;
  totalDebt?: number;
  debtToEquity?: number;
  currentRatio?: number;
  quickRatio?: number;
  // Cash flow essentials
  operatingCashFlow?: number;
  freeCashFlow?: number;
  // Growth
  revenueGrowth?: number;
  earningsGrowth?: number;
  earningsQuarterlyGrowth?: number;
  salesVarQoQ?: number;
  profitVarQoQ?: number;
  // Dividends
  dividendYield?: number;
  payoutRatio?: number;
  // From the same quoteSummary call, kept in ScreenerMetric.summary
  sharesOutstanding?: number; employees?: number; bookValue?: number; revenuePerShare?: number; cashPerShare?: number;
  avgDividendYield5y?: number; dividendPerShare?: number; return1y?: number; avg50?: number; avg200?: number; volume?: number;
  avgVolume?: number; insiderHolding?: number; institutionHolding?: number; freeFloat?: number; targetPrice?: number;
  analysts?: number;
  // From the yearly statements, kept in ScreenerMetric.yearly (lib/company-metrics.ts)
  netWorth?: number; totalAssets?: number; roce?: number; roic?: number; roe3y?: number; roce3y?: number; marginChange1y?: number;
  ebit?: number; interestExpense?: number; profitableYears?: number; interestCover?: number; totalLiabilities?: number;
  workingCapital?: number; capex?: number; cashToProfit?: number; fcfMargin?: number; capexToSales?: number;
  assetTurnover?: number; inventoryTurnover?: number; debtorDays?: number; inventoryDays?: number; payableDays?: number;
  cashCycle?: number; salesGrowth1y?: number; salesGrowth3y?: number; profitGrowth1y?: number; profitGrowth3y?: number;
  epsGrowth1y?: number; epsGrowth3y?: number; netWorthGrowth3y?: number; bookValueGrowth1y?: number; bookValueGrowth3y?: number; risingBookYears?: number; shareGrowth3y?: number; piotroski?: number;
  marketCapGrowth3y?: number; priceGrowth3y?: number; priceGrowth5y?: number; beatNifty3y?: number; biggestFall5y?: number;
  peVsPast?: number; priceAheadOfEps3y?: number; pegReal?: number; fcfYield3y?: number; growthForPrice?: number; worthGap?: number;
  ebitGrowth3y?: number; salesSpeedUp?: number; risingSalesYears?: number; sustainableGrowth?: number;
  roceChange3y?: number; returnOnNewCapital?: number; otherIncomeShare?: number;
  debtToEquityChange3y?: number; cashToProfit3y?: number; accruals?: number; magicRank?: number;
  // Worked out when read, never saved
  earningsYield?: number; fcfYield?: number; priceToCashFlow?: number; priceToFcf?: number; grahamNumber?: number;
  netDebt?: number; netDebtToEbitda?: number; debtToEbitda?: number; altmanZ?: number; fromHigh?: number; fromLow?: number;
  aboveAvg50?: number; aboveAvg200?: number; avg50Over200?: number; tradedValue?: number; targetUpside?: number;
  // The same three kinds, added later: `from` in lib/peer-columns.ts says which is which
  quarterlySales?: number; salesPrecedingQuarter?: number; salesYearAgoQuarter?: number; quarterlyProfit?: number; profitPrecedingQuarter?: number; profitYearAgoQuarter?: number;
  quarterlyOperatingGrowth?: number; quarterlyOperatingMargin?: number; quarterlyMarginChange1y?: number; quarterlyNetMargin?: number; quarterlyProfitVsUsual?: number; risingSalesQuarters?: number;
  risingProfitQuarters?: number; profitableQuarters?: number; netBlock?: number; netBlockGrowth1y?: number; netBlockGrowth3y?: number; capitalWork?: number;
  interestMargin?: number; costOfFunds?: number; provisionsToLoans?: number; loanGrowth1y?: number; depositGrowth1y?: number; loansToDeposits?: number; costToIncome?: number;
  capitalWorkToNetBlock?: number; capexToDepreciation?: number; liquidAssets?: number; liquidToMarketCap?: number; evToEbit?: number; peAverage3y?: number;
  industryPe?: number; peVsIndustry?: number; industryPb?: number; pbVsIndustry?: number; priceToTangibleBook?: number; ncavPerShare?: number;
  grahamUpside?: number; grossProfitToAssets?: number; roeChange3y?: number; marginChange3y?: number; grossMarginChange1y?: number; lowestRoce4y?: number;
  lowestRoe4y?: number; lowestMargin4y?: number; taxRate?: number; debtChange1y?: number; debtChange3y?: number; costOfDebt?: number;
  assetsToEquity?: number; intangiblesToNetWorth?: number; retainedEarnings?: number; cashToEbitda3y?: number; cashFlowGrowth3y?: number; fcfGrowth3y?: number;
  positiveFcfYears?: number; workingCapitalDays?: number; fixedAssetTurnover?: number; debtorDaysChange3y?: number; inventoryDaysChange3y?: number; lowestSalesGrowth3y?: number;
  shareGrowth1y?: number; beneish?: number; ruleOf40?: number; relativeStrength?: number; dividendGrowth3y?: number; dividendToFcf?: number;
  return1w?: number; return1m?: number; return3m?: number; return6m?: number; beatNifty1y?: number; rsi?: number;
  macd?: number; macdSignal?: number; sinceGoldenCross?: number; sinceDeathCross?: number; volatility1y?: number; biggestFall1y?: number;
  volumeWeek?: number; volumeYear?: number; volumeSurge?: number; industrySalesShare?: number;
}

export interface PeerComparison {
  sector?: string;
  industry?: string;
  companies: PeerMetrics[];
}

export type PeerFetchResult = PeerMetrics & { industry?: string; sector?: string };

// Yahoo's `financialData` module (and a few `defaultKeyStatistics` fields like
// netIncomeToCommon) report absolute financial-statement figures — revenue,
// cash, debt, EBITDA, net income — in the company's *reporting* currency, not
// its trading currency. For dual-listed companies like Infosys (reports in
// USD via its ADR, trades in INR on the NSE) this silently produces numbers
// ~80x too small if treated as rupees. Per-share/ratio fields (EPS, book
// value, P/B, enterprise value) are unaffected — Yahoo already normalizes
// those to the trading currency. Verified empirically: INFY.NS's
// financialData.financialCurrency is "USD" while its bookValue/trailingEps
// are already in INR.
// Same in-flight-promise coalescing as the crumb/peer-metrics caches above —
// several peers reporting in the same foreign currency resolving at once
// would otherwise each independently fetch the same FX rate.
const fxRateCache = new Map<string, { promise: Promise<number | null>; expiresAt: number }>();
const FX_TTL_MS = 60 * 60 * 1000;
const FX_FAILURE_TTL_MS = 60 * 1000;

export async function getFxRateToInr(currency?: string | null): Promise<number | null> {
  if (!currency || currency === "INR") return 1;
  const cached = fxRateCache.get(currency);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;

  const promise = fetchFxRateToInrSafe(currency);
  const entry = { promise, expiresAt: Date.now() + FX_TTL_MS };
  fxRateCache.set(currency, entry);
  const rate = await promise;
  if (rate == null && fxRateCache.get(currency) === entry) {
    entry.expiresAt = Date.now() + FX_FAILURE_TTL_MS;
  }
  return rate;
}

async function fetchFxRateToInrSafe(currency: string): Promise<number | null> {
  try {
    const fxQuote = await withRetry(() => yahooFinance.quote(`${currency}INR=X`, {}, withTimeout()));
    return fxQuote?.regularMarketPrice ?? null;
  } catch {
    return null;
  }
}

export interface QuarterlyGrowth {
  salesVarQoQ: number | null;
  profitVarQoQ: number | null;
}

/** The yearly statements as Yahoo sends them, each month's closing price, and the splits and bonuses in between. */
export interface Past {
  years: YearRow[];
  prices: MonthBar[];
  splits: Split[];
}
const NOTHING: Past & Recent = { quarters: [], days: [], years: [], prices: [], splits: [] };
/** Four full years, and the empty one Yahoo sends before them. */
const STATEMENT_YEARS = 5;

/** The price five years ago, and at the year ends before it. */
const PRICE_YEARS = 6;

// These throw when Yahoo does not answer, so the refresher can tell that from "Yahoo has no figures".
export async function fetchPast(ticker: string): Promise<Past> {
  const [years, { bars, splits }] = await Promise.all([fetchYears(ticker), fetchMonths(ticker)]);
  return { years, prices: bars, splits: splits.filter((s) => s.denominator > 0).map((s) => ({ date: new Date(s.date), times: s.numerator / s.denominator })) };
}

async function fetchMonths(ticker: string): Promise<{ bars: MonthBar[]; splits: SplitEvent[] }> {
  const now = new Date();
  const result = await withRetry(() =>
    yahooFinance.chart(ticker, { period1: addDays(now, -PRICE_YEARS * 366), period2: now, interval: "1mo" }, withTimeout())
  );
  const bars = completeBars(result?.quotes ?? []);
  const splits = result?.events?.splits ?? [];
  return { bars: splits.length ? applyGaps(bars, await gapsFromDaily(ticker, bars, splits)) : bars, splits };
}

/** What the Nifty 50 grew a year over three years. */
export function fetchNiftyGrowth(): Promise<number | null> {
  if (niftyGrowth && Date.now() - niftyGrowth.at < NIFTY_TTL_MS) return niftyGrowth.answer;
  const asked = { at: Date.now(), answer: fetchMonths("^NSEI").then(({ bars }) => indexGrowth(bars, 3)) };
  niftyGrowth = asked;
  asked.answer.catch(() => { if (niftyGrowth === asked) niftyGrowth = null; });
  return asked.answer;
}
const NIFTY_TTL_MS = 60 * 60 * 1000;
let niftyGrowth: { at: number; answer: Promise<number | null> } | null = null;

/** The yearly statements by themselves. */
export async function fetchYears(ticker: string): Promise<YearRow[]> {
  const period1 = `${new Date().getFullYear() - STATEMENT_YEARS}-01-01`;
  const years = await withRetry(() =>
    // Not checked against the library's schema: it refuses a whole answer over one unknown field.
    yahooFinance.fundamentalsTimeSeries(ticker, { period1, type: "annual", module: "all" }, { ...withTimeout(), validateResult: false })
  );
  return (years as YearRow[]).filter((y) => y?.date);
}

/** Five quarters, and time for the newest to be reported. */
const QUARTERS_BACK_DAYS = 560;
/** A year of prices, and enough before it for a 200-day average some months ago. */
const DAILY_BACK_DAYS = 420;

export interface Recent {
  quarters: IncomeStatementPeriod[];
  days: StockHistory[];
}

/** The last quarters and daily prices. Read after every close. Throws when Yahoo does not answer. */
export async function fetchRecent(ticker: string): Promise<Recent> {
  const [quarters, days] = await Promise.all([fetchQuarters(ticker), fetchDays(ticker)]);
  return { quarters, days };
}

async function fetchQuarters(ticker: string): Promise<IncomeStatementPeriod[]> {
  const period1 = addDays(new Date(), -QUARTERS_BACK_DAYS).toISOString().split("T")[0];
  const rows = await withRetry(() =>
    yahooFinance.fundamentalsTimeSeries(ticker, { period1, type: "quarterly", module: "financials" }, { ...withTimeout(), validateResult: false })
  );
  return fillRevenue(
    (rows as (YearRow & { netInterestIncome?: number })[])
      .filter((el) => el?.date)
      .map((el) => ({
        date: new Date(el.date).toISOString(),
        periodType: "quarterly" as const,
        revenue: el.totalRevenue ?? undefined,
        operatingRevenue: el.operatingRevenue ?? undefined,
        operatingIncome: el.operatingIncome ?? undefined,
        netIncome: el.netIncome ?? undefined,
        netInterestIncome: el.netInterestIncome ?? undefined,
        costOfRevenue: el.costOfRevenue ?? undefined,
        grossProfit: el.grossProfit ?? undefined,
      }))
  );
}

/** Daily bars up to the last close: a day still trading has only part of its volume. */
async function fetchDays(ticker: string): Promise<StockHistory[]> {
  const now = new Date();
  const result = await withRetry(() =>
    yahooFinance.chart(ticker, { period1: addDays(now, -DAILY_BACK_DAYS), period2: now, interval: "1d" }, withTimeout())
  );
  const closed = new Date(lastClose(now.getTime())).toISOString().split("T")[0];
  const bars = completeBars(result?.quotes ?? []).filter((b) => b.date <= closed);
  return applyGaps(bars, splitGaps(bars, result?.events?.splits ?? []));
}

/** What the Nifty 50 moved in a year. */
export function fetchNiftyYear(): Promise<number | null> {
  if (niftyYear && Date.now() - niftyYear.at < NIFTY_TTL_MS) return niftyYear.answer;
  const asked = { at: Date.now(), answer: fetchDays("^NSEI").then(yearMove) };
  niftyYear = asked;
  asked.answer.catch(() => { if (niftyYear === asked) niftyYear = null; });
  return asked.answer;
}
let niftyYear: { at: number; answer: Promise<number | null> } | null = null;

/** `rate` turns the quarters into rupees. */
export function metricsFromRecent({ quarters, days }: Recent, { rate, nifty1y }: { rate: number | null; nifty1y: number | null }): RecentMetrics {
  return {
    ...quarterMetrics(quarters.map((q) => ({ date: q.date, sales: q.revenue, operatingProfit: q.operatingIncome, profit: q.netIncome })), { rate }),
    ...trendMetrics(days, { nifty1y }),
  };
}

/** The newest quarter against the one before it. Lenders get no sales growth: see `fillRevenue`. */
export function quarterlyGrowth(rows: IncomeStatementPeriod[]): QuarterlyGrowth {
  const [latest, prior] = lastQuarters(fillRevenue(rows), 2);
  const change = (now?: number, before?: number): number | null =>
    now == null || before == null || before === 0 ? null : (now - before) / Math.abs(before);
  return { salesVarQoQ: change(latest?.revenue, prior?.revenue), profitVarQoQ: change(latest?.netIncome, prior?.netIncome) };
}

// Peer-metrics results are identical for every caller within a short window
// (Industry pagination re-requests the same tickers on Prev/Back, multiple
// users browsing the same popular sector, etc.) — an in-memory TTL cache
// avoids re-issuing the 3 Yahoo calls per ticker on every hit. Same pattern
// as `crumbCache`/`fxRateCache` below. Failed fetches get a short TTL so a
// transient Yahoo hiccup doesn't get "stuck" for the full cache window.
const PEER_METRICS_CACHE_TTL_MS = 5 * 60 * 1000;
const PEER_METRICS_FAILURE_TTL_MS = 30 * 1000;
// Stores the in-flight promise, not the resolved value, so concurrent
// requests for the same uncached ticker (Industry + Compare both loading the
// same popular stock at once, several users opening the same trending
// company) share one fetch instead of each independently firing their own —
// otherwise every one of those 3 Yahoo calls per ticker multiplies by however
// many requests land in that window.
const peerMetricsCache = new Map<string, { promise: Promise<PeerFetchResult | null>; expiresAt: number }>();

/**
 * `needsGrowth` controls whether the (heaviest, most timeout-prone) QoQ
 * growth call fires. Cached by `${ticker}:${needsGrowth}` rather than just
 * `ticker` so a growth-skipping caller (the screener, for queries that don't
 * reference growth metrics) can never poison the cache for a later
 * growth-needing caller with incomplete data — the two variants simply don't
 * share a cache entry.
 */
export async function fetchPeerMetrics(ticker: string, needsGrowth = true): Promise<PeerFetchResult | null> {
  const cacheKey = `${ticker}:${needsGrowth}`;
  const cached = peerMetricsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.promise;
  }

  const promise = fetchPeerMetricsSnapshotFirst(ticker, needsGrowth);
  const entry = { promise, expiresAt: Date.now() + PEER_METRICS_CACHE_TTL_MS };
  peerMetricsCache.set(cacheKey, entry);
  // fetchPeerMetricsUncached never rejects (it catches internally), so this
  // just corrects the optimistic success TTL down to the shorter failure
  // TTL once we know the fetch actually came back empty.
  promise.then((data) => {
    if (data == null && peerMetricsCache.get(cacheKey) === entry) {
      entry.expiresAt = Date.now() + PEER_METRICS_FAILURE_TTL_MS;
    }
  });
  return promise;
}

// The Postgres screener snapshot (see lib/screener-universe.ts) doubles as a
// shared L2 for peer metrics: any company in it can be served without a
// single Yahoo call. Good from one market close to a little after the next,
// which is how long the daily refresh may take to come round.
const SNAPSHOT_GRACE_MS = 3 * 60 * 60 * 1000;
const SNAPSHOT_GROWTH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** The metrics one company's past gives, in rupees. */
export function metricsFromPast(
  { years, prices, splits }: Past,
  { sector, industry, price, marketCap, peRatio, statementRate: label, nifty3y }: Pick<PeerFetchResult, "sector" | "industry" | "price" | "marketCap" | "peRatio"> & { statementRate: number | null; nifty3y: number | null }
): YearlyMetrics {
  const profit = latestYearProfit(years.map((y) => ({ date: new Date(y.date).toISOString(), periodType: "annual", netIncome: y.netIncome })));
  const expectedProfit = marketCap && peRatio ? marketCap / peRatio : null;
  const rate = statementRate({ rate: label, profit, expectedProfit });
  return {
    ...yearlyMetrics(years, { lender: isLender(sector, industry), rate }),
    ...priceMetrics(prices, years, { rate }),
    ...(nifty3y !== null && { nifty3y }),
    ...(price && { readPrice: price }),
    ...(rate !== null && { rate }),
    history: yearlyHistory(years, prices, { rate, shares: marketCap && price ? marketCap / price : null, splits }),
    flows: flowsOf(years, { lender: isLender(sector, industry), rate }),
    made: MADE,
    readAt: Date.now(),
  };
}

/** Maps a snapshot row back to the shape `fetchPeerMetrics` returns. Null columns become absent keys. */
export function snapshotRowToPeerMetrics(row: ScreenerMetric): PeerFetchResult {
  const metrics: PeerFetchResult & YearlyMetrics = {
    symbol: row.symbol,
    name: row.name,
    sector: row.sector ?? undefined,
    industry: row.industry ?? undefined,
  };
  for (const { key } of PEER_COLUMNS) {
    const value = row[key as keyof ScreenerMetric];
    if (typeof value === "number") (metrics as unknown as Record<string, number>)[key] = value;
  }
  return workedOut({ ...metrics, ...(row.summary as Partial<PeerMetrics> | null), ...(row.yearly as YearlyMetrics | null) });
}

async function readSnapshotPeerMetrics(ticker: string, needsGrowth: boolean): Promise<PeerFetchResult | null> {
  try {
    const root = ticker.toUpperCase().replace(/\.(NS|BO)$/i, "");
    const row = await prisma.screenerMetric.findUnique({ where: { symbol: root } });
    if (!row) return null;
    if (closeMissed(row.fundamentalsUpdatedAt, Date.now(), SNAPSHOT_GRACE_MS)) return null;
    if (needsGrowth && (row.growthUpdatedAt == null || Date.now() - row.growthUpdatedAt.getTime() > SNAPSHOT_GROWTH_TTL_MS)) {
      return null;
    }
    return snapshotRowToPeerMetrics(row);
  } catch {
    // DB hiccup — degrade to the live path rather than failing the caller.
    return null;
  }
}

async function fetchPeerMetricsSnapshotFirst(ticker: string, needsGrowth: boolean): Promise<PeerFetchResult | null> {
  const fromSnapshot = await readSnapshotPeerMetrics(ticker, needsGrowth);
  if (fromSnapshot) return fromSnapshot;
  return fetchPeerMetricsUncached(ticker, needsGrowth);
}

export async function fetchPeerQuote(ticker: string) {
  return withRetry(() => yahooFinance.quote(ticker, {}, withTimeout()));
}

export async function fetchPeerQuoteSummary(ticker: string) {
  return withRetry(() =>
    yahooFinance
      .quoteSummary(
        ticker,
        { modules: ["summaryProfile", "financialData", "defaultKeyStatistics", "summaryDetail"] },
        withTimeout()
      )
      .catch(() => null)
  );
}
type YahooQuoteSummaryResult = Awaited<ReturnType<typeof fetchPeerQuoteSummary>>;

async function fetchPeerMetricsUncached(ticker: string, needsGrowth = true): Promise<PeerFetchResult | null> {
  try {
    const [quote, summary, recent, past, nifty3y, nifty1y] = await Promise.all([
      fetchPeerQuote(ticker),
      fetchPeerQuoteSummary(ticker),
      needsGrowth ? fetchRecent(ticker).catch(() => NOTHING) : NOTHING,
      needsGrowth ? fetchPast(ticker).catch(() => NOTHING) : NOTHING,
      needsGrowth ? fetchNiftyGrowth().catch(() => null) : null,
      needsGrowth ? fetchNiftyYear().catch(() => null) : null,
    ]);
    const metrics = await assemblePeerMetrics(ticker, quote as Partial<MarketRow>, summary);
    if (!metrics) return null;
    const { statementRate, ...rest } = metrics;
    const growth = quarterlyGrowth(recent.quarters);
    const yearly = metricsFromPast(past, { ...rest, statementRate, nifty3y });
    return workedOut({
      ...rest,
      salesVarQoQ: growth.salesVarQoQ ?? undefined,
      profitVarQoQ: growth.profitVarQoQ ?? undefined,
      ...yearly,
      ...metricsFromRecent(recent, { rate: yearly.rate ?? null, nifty1y }),
    });
  } catch {
    return null;
  }
}

/**
 * Turns one company's already-fetched Yahoo payloads into `PeerMetrics`.
 * Split from `fetchPeerMetricsUncached` so the snapshot refresher can inject
 * rows of the market list instead of paying one quote call per company.
 */
export async function assemblePeerMetrics(
  ticker: string,
  quote: Partial<MarketRow> | undefined,
  summary: YahooQuoteSummaryResult
): Promise<(PeerFetchResult & { statementRate: number | null }) | null> {
  try {
    if (!quote || quote.regularMarketPrice == null) {
      return null;
    }

    const fd = summary?.financialData;
    const ks = summary?.defaultKeyStatistics;
    const sd = summary?.summaryDetail;
    const sp = summary?.summaryProfile;

    // Only fetches (and only on a cache miss) when a peer actually reports in
    // a non-INR currency — the common case (financialCurrency === "INR" or
    // absent) short-circuits to a rate of 1 with no network call.
    const fxRate = await getFxRateToInr(fd?.financialCurrency);
    const toInr = (v?: number): number | undefined => (v == null || fxRate == null ? undefined : v * fxRate);

    // Yahoo divides a value in rupees by sales or EBITDA in the reporting currency, so Infosys would show an EV/EBITDA of 895.
    const overInr = (v?: number): number | undefined => (v == null || fxRate == null ? undefined : v / fxRate);

    return {
      symbol: ticker.replace(/\.(NS|BO)$/i, ""),
      name: quote.longName || quote.shortName || ticker,
      price: quote.regularMarketPrice,
      changePercent: quote.regularMarketChangePercent,
      marketCap: quote.marketCap,
      fiftyTwoWeekHigh: sd?.fiftyTwoWeekHigh,
      fiftyTwoWeekLow: sd?.fiftyTwoWeekLow,
      peRatio: sd?.trailingPE,
      forwardPE: sd?.forwardPE ?? ks?.forwardPE,
      priceToBook: ks?.priceToBook,
      pegRatio: ks?.pegRatio,
      priceToSales: overInr(sd?.priceToSalesTrailing12Months),
      enterpriseValue: ks?.enterpriseValue,
      evToEbitda: overInr(ks?.enterpriseToEbitda),
      evToRevenue: overInr(ks?.enterpriseToRevenue),
      beta: sd?.beta ?? ks?.beta,
      roe: fd?.returnOnEquity,
      roa: fd?.returnOnAssets,
      netMargin: fd?.profitMargins,
      grossMargin: fd?.grossMargins,
      operatingMargin: fd?.operatingMargins,
      ebitdaMargin: fd?.ebitdaMargins,
      revenue: toInr(fd?.totalRevenue),
      grossProfit: toInr(fd?.grossProfits),
      ebitda: toInr(fd?.ebitda),
      netIncome: toInr(ks?.netIncomeToCommon),
      trailingEps: ks?.trailingEps,
      forwardEps: ks?.forwardEps,
      totalCash: toInr(fd?.totalCash),
      totalDebt: toInr(fd?.totalDebt),
      debtToEquity: fd?.debtToEquity,
      currentRatio: fd?.currentRatio,
      quickRatio: fd?.quickRatio,
      // No cash flow here: Yahoo's yearly figure often has the wrong sign. It comes from the statements.
      revenueGrowth: fd?.revenueGrowth,
      earningsGrowth: fd?.earningsGrowth,
      earningsQuarterlyGrowth: ks?.earningsQuarterlyGrowth,
      dividendYield: sd?.dividendYield,
      payoutRatio: sd?.payoutRatio,
      // Left out: Yahoo's all-time high, which forgets splits (Tata Steel: 654.90 at a price of 170).
      sharesOutstanding: ks?.sharesOutstanding || undefined,
      employees: sp?.fullTimeEmployees,
      bookValue: ks?.bookValue,
      revenuePerShare: toInr(fd?.revenuePerShare),
      cashPerShare: toInr(fd?.totalCashPerShare),
      avgDividendYield5y: sd?.fiveYearAvgDividendYield,
      dividendPerShare: sd?.dividendRate,
      return1y: ks?.["52WeekChange"],
      avg50: sd?.fiftyDayAverage,
      avg200: sd?.twoHundredDayAverage,
      volume: sd?.volume,
      avgVolume: sd?.averageVolume,
      insiderHolding: (ks?.heldPercentInsiders ?? 2) > 1 ? undefined : ks?.heldPercentInsiders,
      institutionHolding: ks?.heldPercentInstitutions,
      freeFloat: ks?.floatShares && ks.sharesOutstanding ? Math.min(1, ks.floatShares / ks.sharesOutstanding) : undefined,
      targetPrice: fd?.targetMeanPrice,
      analysts: fd?.numberOfAnalystOpinions,
      statementRate: fxRate,
      sector: sp?.sector,
      industry: sp?.industry,
    };
  } catch {
    return null;
  }
}

/**
 * Runs `fn` over `items` with at most `limit` requests in flight at a time.
 * A true sliding-window pool, not fixed-size batches — the next item starts
 * the instant any slot frees up, rather than waiting for an entire batch
 * (including its slowest/timed-out straggler) to finish before starting the
 * next `limit`. That batching used to waste up to the full per-item timeout
 * on every batch whenever one item was slow, multiplied by every batch.
 */
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export function stripInternal(m: PeerFetchResult): PeerMetrics {
  const { industry: _industry, sector: _sector, ...rest } = m;
  return rest;
}

/**
 * Fetches full peer-style metrics for an arbitrary set of already-resolved
 * Yahoo tickers — the building block for the user-driven "Compare" feature
 * (as opposed to `getPeerComparison`'s single-symbol auto-discovery flow).
 * Exchange resolution (symbol -> ticker) is the caller's responsibility via
 * `getYahooTicker`, since that needs a Prisma lookup this module doesn't do.
 */
export async function getMultiCompanyMetrics(tickers: string[]): Promise<(PeerMetrics | null)[]> {
  const results = await mapWithConcurrency(tickers, 5, fetchPeerMetrics);
  return results.map((r) => (r ? stripInternal(r) : null));
}

// --- Yahoo custom equity screener (region + sector), reverse-engineered from ---
// --- Python yfinance's EquityQuery/screen(), which POSTs this exact shape.   ---
// yahoo-finance2 (the npm client) only exposes Yahoo's *predefined* screens
// (day_gainers, most_actives, etc) via GET — arbitrary field queries like
// "region=in AND sector=X" require a POST to a different endpoint with a
// crumb, which the npm client's module system never issues (it's GET-only
// internally). This talks to that endpoint directly.
const YAHOO_SCREENER_URL = "https://query1.finance.yahoo.com/v1/finance/screener";
const YAHOO_CRUMB_URL = "https://query1.finance.yahoo.com/v1/test/getcrumb";
const CRUMB_TTL_MS = 20 * 60 * 1000;

// Stores the in-flight *promise*, not the resolved value — if several
// requests land while the crumb is being (re-)fetched, they all await the
// same promise instead of each independently starting their own 2-hop
// handshake (cache stampede). Failures clear themselves out (see below)
// rather than being remembered for the full TTL.
let crumbCache: { promise: Promise<{ crumb: string; cookie: string }>; expiresAt: number } | null = null;

async function getYahooCrumb(): Promise<{ crumb: string; cookie: string }> {
  if (crumbCache && crumbCache.expiresAt > Date.now()) {
    return crumbCache.promise;
  }
  const promise = withRetry(() => fetchYahooCrumbUncached());
  const entry = { promise, expiresAt: Date.now() + CRUMB_TTL_MS };
  crumbCache = entry;
  promise.catch(() => {
    if (crumbCache === entry) crumbCache = null;
  });
  return promise;
}

async function fetchYahooCrumbUncached(): Promise<{ crumb: string; cookie: string }> {
  const consentRes = await fetch("https://fc.yahoo.com", {
    redirect: "manual",
    signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS),
  });
  const setCookies = consentRes.headers.getSetCookie?.() ?? [];
  const cookie = setCookies.map((c) => c.split(";")[0]).join("; ");

  const crumbRes = await fetch(YAHOO_CRUMB_URL, {
    headers: { cookie, "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS),
  });
  if (!crumbRes.ok) {
    throw new Error(`getcrumb failed: ${crumbRes.status}`);
  }
  const crumb = await crumbRes.text();
  return { crumb, cookie };
}

// Sector screener pages rarely change within a browsing session — caching
// each (sector, offset, size) page for the same window as the crumb avoids
// a full authenticated POST on every Prev/Next click or repeat sector visit.
// Same in-flight-promise coalescing as the crumb cache above, for the same
// reason (concurrent Industry-page requests for a popular sector).
const SECTOR_SCREEN_CACHE_TTL_MS = CRUMB_TTL_MS;
const sectorScreenCache = new Map<string, { promise: Promise<string[]>; expiresAt: number }>();

/**
 * Screens NSE/BSE-listed equities by exact sector match — or the whole
 * region when `sector` is omitted — sorted by market cap descending.
 * Mirrors `EquityQuery('and', [eq(region,'in'), eq(sector,X)])` from the
 * Python library (dropping the sector operand entirely when unset).
 * Returns raw Yahoo tickers (e.g. "DLF.NS").
 */
export async function screenEquities(options: { sector?: string; size?: number; offset?: number } = {}): Promise<string[]> {
  const { sector, size = 90, offset = 0 } = options;
  const cacheKey = `${sector ?? "*"}:${offset}:${size}`;
  const cached = sectorScreenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.promise;
  }

  const promise = withRetry(() => screenEquitiesUncached(sector, size, offset));
  sectorScreenCache.set(cacheKey, { promise, expiresAt: Date.now() + SECTOR_SCREEN_CACHE_TTL_MS });
  promise.catch(() => {
    const entry = sectorScreenCache.get(cacheKey);
    if (entry?.promise === promise) sectorScreenCache.delete(cacheKey);
  });
  return promise;
}

/** Thin single-sector wrapper for the existing Industry/Peers callers. */
export async function screenBySector(sector: string, size = 90, offset = 0): Promise<string[]> {
  return screenEquities({ sector, size, offset });
}

async function screenEquitiesUncached(sector: string | undefined, size: number, offset: number): Promise<string[]> {
  return (await fetchScreenPage(sector, size, offset)).rows.map((r) => r.symbol);
}

async function fetchScreenPage(sector: string | undefined, size: number, offset: number): Promise<{ rows: MarketRow[]; total: number }> {
  const { crumb, cookie } = await getYahooCrumb();

  const operands: unknown[] = [{ operator: "EQ", operands: ["region", "in"] }];
  if (sector) operands.push({ operator: "EQ", operands: ["sector", sector] });

  const body = {
    offset,
    size,
    sortField: "intradaymarketcap",
    sortType: "DESC",
    userId: "",
    userIdType: "guid",
    quoteType: "EQUITY",
    query: { operator: "AND", operands },
  };

  const url = `${YAHOO_SCREENER_URL}?corsDomain=finance.yahoo.com&formatted=false&lang=en-US&region=US&crumb=${encodeURIComponent(crumb)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie, "User-Agent": "Mozilla/5.0" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS),
  });

  if (!res.ok) {
    // A stale crumb/cookie pair is the most likely cause of a 4xx here;
    // drop the cache so the retry (and any call after it) re-authenticates
    // instead of looping on the same bad credentials.
    crumbCache = null;
    throw new Error(`screener failed: ${res.status}`);
  }

  const json = await res.json();
  const result = json?.finance?.result?.[0];
  return { rows: (result?.quotes ?? []).filter((q: MarketRow) => !!q?.symbol), total: result?.total ?? 0 };
}

/**
 * Discovers peer companies in the same industry and compares them on
 * valuation/profitability/leverage metrics.
 *
 * Primary discovery is a direct sector+region screen (see `screenBySector`)
 * — the same broad net Python's `yf.screen(EquityQuery(...))` casts, just
 * called directly since yahoo-finance2 doesn't expose it. A free-text
 * `search(industry)` (e.g. "Information Technology Services") was tried
 * first and verified empirically useless — it returns nothing for
 * TCS/INFY/RELIANCE. Yahoo's "similar companies" graph
 * (`recommendationsBySymbol`) was tried second and works for some sectors
 * (banks, IT) but misses others entirely (0 results for Real Estate, Steel)
 * since it's correlation-based, not classification-based — it's kept here
 * only as a fallback if the screen call itself fails (crumb/cookie hiccup).
 * Either way, each candidate's exact industry string is verified via its
 * own profile before being accepted — discovery is just the funnel, the
 * industry match is the actual filter.
 */
export async function getPeerComparison(
  symbol: string,
  exchange?: string,
  maxPeers = 10
): Promise<PeerComparison> {
  try {
    const ticker = getYahooTicker(symbol, exchange);
    const target = await fetchPeerMetrics(ticker);

    if (!target) {
      return { companies: [] };
    }
    if (!target.industry) {
      return { sector: target.sector, companies: [stripInternal({ ...target, isCurrent: true })] };
    }

    const { industry, sector } = target;

    // NSE-only, same as the Python script's explicit rule — Yahoo lists most
    // Indian companies on both NSE (.NS) and BSE (.BO), and admitting both
    // would show the same company twice under slightly different quote data.
    const isNseSymbol = (s?: string) => !!s && s.toUpperCase().endsWith(".NS");
    const targetBase = target.symbol.toUpperCase();
    const notTarget = (s: string) => s.toUpperCase().replace(/\.(NS|BO)$/i, "") !== targetBase;

    let candidateSymbols: string[] = [];
    try {
      const screened = sector ? await screenBySector(sector, Math.max(maxPeers * 6, 60)) : [];
      candidateSymbols = screened.filter((s) => isNseSymbol(s) && notTarget(s));
    } catch (error) {
      console.error(`Sector screen failed for ${symbol}, falling back to recommendation graph:`, error);
    }

    if (candidateSymbols.length === 0) {
      const hop1 = await yahooFinance
        .recommendationsBySymbol(ticker, {}, withTimeout())
        .catch(() => null);
      const hop1Symbols = (hop1?.recommendedSymbols ?? []).map((r) => r.symbol);

      const hop2Lists = await mapWithConcurrency(hop1Symbols.slice(0, 5), 5, (s) =>
        yahooFinance.recommendationsBySymbol(s, {}, withTimeout()).catch(() => null)
      );
      const hop2Symbols = hop2Lists.flatMap((r) => r?.recommendedSymbols?.map((rec) => rec.symbol) ?? []);

      candidateSymbols = Array.from(new Set([...hop1Symbols, ...hop2Symbols])).filter(
        (s) => isNseSymbol(s) && notTarget(s)
      );
    }

    // Bound worst-case API calls — candidates are already market-cap sorted
    // when they came from the sector screen, so this keeps the largest names.
    candidateSymbols = candidateSymbols.slice(0, 40);

    const candidateMetrics = await mapWithConcurrency(candidateSymbols, 5, fetchPeerMetrics);

    const seen = new Set<string>();
    const peers = candidateMetrics
      .filter(
        (m): m is PeerFetchResult =>
          m != null && m.industry === industry && !!m.marketCap && m.marketCap > 0
      )
      .sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0))
      .filter((m) => {
        const key = m.symbol.toUpperCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, maxPeers)
      .map(stripInternal);

    return {
      sector,
      industry,
      companies: [stripInternal({ ...target, isCurrent: true }), ...peers],
    };
  } catch (error) {
    console.error(`Error fetching peer comparison for ${symbol}:`, error);
    return { companies: [] };
  }
}

const SECTOR_PAGE_CONCURRENCY = 20;

export interface SectorScreenResult {
  sector: string;
  companies: PeerMetrics[];
  page: number;
  /** True if this page came back full, so a next page is worth requesting. */
  hasMore: boolean;
}

/**
 * Screens NSE+BSE-listed equities in a given Yahoo sector and fetches full
 * peer-style metrics for one page of them, ordered by market cap descending.
 *
 * Unlike `getPeerComparison` (single-symbol peer discovery, NSE-only by
 * design to avoid double-counting a target's own dual listing), this keeps
 * both `.NS` and `.BO` results since the whole point is exhaustive sector
 * coverage. Dual-listed companies are deduped in two passes, each scoped to
 * the current page only (no cross-page state): first cheaply by ticker root
 * (handles the common ABC.NS/ABC.BO case), then — after fetching full
 * metrics — by normalized company name, since some BSE listings use a
 * numeric scrip code ticker (e.g. "500325.BO") that shares no ticker root
 * with its NSE counterpart and would otherwise slip past pass 1. Because
 * dedup is page-local, a page can come back with fewer than `pageSize` rows
 * when it happens to contain several dual-listings — accepted trade-off for
 * keeping pagination stateless (each page is one clean offset-based screen).
 */
/**
 * For `getCompaniesBySector`: dedupes raw
 * screener tickers (first cheaply by ticker root, then — after fetching
 * full metrics — by normalized company name, since some BSE listings use a
 * numeric scrip-code ticker that shares no root with its NSE counterpart),
 * fetches full peer-style metrics, and sorts by market cap descending.
 */
async function resolveScreenedMetrics(tickers: string[]): Promise<PeerMetrics[]> {
  const rootSeen = new Set<string>();
  const byRootDeduped: string[] = [];
  for (const ticker of tickers) {
    const root = ticker.toUpperCase().replace(/\.(NS|BO)$/i, "");
    if (rootSeen.has(root)) continue;
    rootSeen.add(root);
    byRootDeduped.push(ticker);
  }

  const candidateMetrics = await mapWithConcurrency(byRootDeduped, SECTOR_PAGE_CONCURRENCY, (ticker) =>
    fetchPeerMetrics(ticker).then((m) => (m ? { ticker, metrics: m } : null))
  );

  const nameSeen = new Set<string>();
  return candidateMetrics
    .filter((c): c is { ticker: string; metrics: PeerFetchResult } => c != null && !!c.metrics.marketCap && c.metrics.marketCap > 0)
    .sort((a, b) => (b.metrics.marketCap ?? 0) - (a.metrics.marketCap ?? 0))
    .filter((c) => {
      const key = normalizeCompanyName(c.metrics.name);
      if (nameSeen.has(key)) return false;
      nameSeen.add(key);
      return true;
    })
    .map((c) => stripInternal(c.metrics));
}

export async function getCompaniesBySector(
  yahooSector: string,
  page = 1,
  pageSize = 30
): Promise<SectorScreenResult> {
  const offset = (page - 1) * pageSize;
  const screened = await screenBySector(yahooSector, pageSize, offset);
  const companies = await resolveScreenedMetrics(screened);

  return {
    sector: yahooSector,
    companies,
    page,
    hasMore: screened.length === pageSize,
  };
}

// Yahoo's screener endpoint rejects page sizes above ~250 (empirically
// verified: 250 succeeds, 500 returns a null result).
const SCREEN_PAGE_SIZE = 250;
const LIST_CONCURRENCY = 5;
// Rows can shift between pages while the list is read, so a few may be missed. More than this is a broken answer.
const LIST_COMPLETE = 0.97;

/** Every page of one screen. Throws when Yahoo gives noticeably fewer rows than it says it has. */
async function fetchWholeScreen(sector?: string): Promise<MarketRow[]> {
  const page = (offset: number) => withRetry(() => fetchScreenPage(sector, SCREEN_PAGE_SIZE, offset));
  const first = await page(0);
  const offsets: number[] = [];
  for (let at = SCREEN_PAGE_SIZE; at < first.total; at += SCREEN_PAGE_SIZE) offsets.push(at);
  const rest = await mapWithConcurrency(offsets, LIST_CONCURRENCY, page);
  const bySymbol = new Map([first, ...rest].flatMap((p) => p.rows).map((r) => [r.symbol, r]));
  if (bySymbol.size === 0 || bySymbol.size < first.total * LIST_COMPLETE) throw new Error(`Yahoo's list is short: ${bySymbol.size} of ${first.total}`);
  return [...bySymbol.values()];
}

/** Every Indian share Yahoo lists, NSE and BSE, with today's price and value: about 35 requests, 4 seconds. */
export const fetchMarketList = () => fetchWholeScreen();

/** Which sector each ticker is in. The list itself does not say, so each sector is asked for. A sector that fails is left out. */
export async function fetchSectors(): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (const { yahooSector } of INDUSTRY_SECTORS) {
    const rows = await fetchWholeScreen(yahooSector).catch((error) => {
      console.error(`[fetchSectors] ${yahooSector} failed:`, error);
      return [];
    });
    for (const row of rows) found.set(row.symbol, yahooSector);
  }
  return found;
}
