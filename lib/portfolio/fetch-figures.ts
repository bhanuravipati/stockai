import { latestYearProfit, statementRate } from "@/lib/money";
import { newsWithNameFallback } from "@/lib/news/company-news";
import {
  getBalanceSheet, getCompanyInfo, getCompanyNews, getFinancialRatios, getFxRateToInr, getIncomeStatement, getMarketSeries,
  getPeerComparison, getPriceHistory, getQuote, mapWithConcurrency, searchNews, type PeerMetrics,
} from "@/lib/yfinance";
import { againstNifty, calendarYears, fiscalYears, fundamentalItems, isFinancial, peerItems, returnOver, yearlyGrowth, type PriceBar } from "./figures";
import type { Figures, FiscalYear, Item, PeerRow } from "./types";

const NIFTY = "^NSEI";
/** Six years, so five whole calendar years each have a starting price. */
const PRICE_DAYS = 6 * 366 + 14;
const PEER_PRICE_DAYS = 3 * 366 + 14;
const PEERS = 5;

export interface CompanyFigures {
  sector: string | null;
  industry: string | null;
  price: number;
  marketCap: number | null;
  figures: Figures;
  /** Turns the company's statements into rupees; null when there is no exchange rate. */
  statementRate: number | null;
  items: Item[];
  headlines: { title: string; url: string; date: string }[];
}

async function statements(
  symbol: string,
  exchange: string,
  { expectedProfit = null, ...options }: { shares: number | null; rate: number | null; financial: boolean; expectedProfit?: number | null }
) {
  const [income, balance] = await Promise.all([getIncomeStatement(symbol, exchange), getBalanceSheet(symbol, exchange)]);
  const rate = statementRate({ rate: options.rate, profit: latestYearProfit(income), expectedProfit });
  const years = fiscalYears(income.filter((r) => r.periodType === "annual"), balance.filter((r) => r.periodType === "annual"), { ...options, rate });
  return { years, rate };
}

function peerRow(m: PeerMetrics, isCurrent: boolean, years: FiscalYear[], bars: PriceBar[]): PeerRow {
  const grows = m.trailingEps && m.forwardEps && m.trailingEps > 0;
  return {
    symbol: m.symbol,
    name: m.name,
    isCurrent,
    roe: m.roe ?? years.at(-1)?.roe ?? null,
    roce: years.at(-1)?.roce ?? null,
    salesGrowth: yearlyGrowth(years.map((y) => y.sales)),
    epsGrowth: yearlyGrowth(years.map((y) => y.eps)),
    expectedEps: grows ? m.forwardEps! / m.trailingEps! - 1 : null,
    shareReturn: returnOver(bars, 3),
  };
}

/** Everything code can work out about the company. Null when Yahoo has no price for it. */
export async function fetchFigures(symbol: string, exchange: string, name: string): Promise<CompanyFigures | null> {
  const quote = await getQuote(symbol, exchange);
  if (!quote) return null;

  const [info, ratios, comparison, bars, market, news] = await Promise.all([
    getCompanyInfo(symbol, exchange),
    getFinancialRatios(symbol, exchange),
    getPeerComparison(symbol, exchange, PEERS),
    getPriceHistory(symbol, PRICE_DAYS, exchange),
    getMarketSeries([NIFTY], PRICE_DAYS),
    newsWithNameFallback({ getCompanyNews, searchNews, getCompanyInfo }, { symbol, exchange, name, limit: 10 }).catch(() => []),
  ]);
  const sector = info?.sector ?? null;
  const financial = isFinancial(sector);
  const marketCap = info?.marketCap ?? quote.marketCap ?? null;
  const shares = marketCap ? marketCap / quote.price : null;
  const nifty = market[NIFTY] ?? [];
  const { years: fiscal, rate } = await statements(symbol, exchange, {
    shares, financial, rate: await getFxRateToInr(ratios.financialCurrency), expectedProfit: marketCap && ratios.peRatio ? marketCap / ratios.peRatio : null,
  });

  const own = comparison.companies.find((c) => c.isCurrent);
  const others = await mapWithConcurrency(comparison.companies.filter((c) => !c.isCurrent), 3, async (peer) => {
    const [{ years }, prices] = await Promise.all([
      // Only growth rates are read from a competitor's statements, so its currency and share count do not matter.
      statements(peer.symbol, "NSE", { shares: 1, rate: 1, financial }),
      getPriceHistory(peer.symbol, PEER_PRICE_DAYS, "NSE"),
    ]);
    return peerRow(peer, false, years, prices);
  });
  const figures: Figures = {
    fiscal,
    calendar: calendarYears(bars, nifty, shares),
    againstNifty: againstNifty(bars, nifty),
    peers: own && others.length ? [peerRow({ ...own, name }, true, fiscal, bars), ...others] : [],
  };
  return {
    sector,
    industry: info?.industry ?? null,
    price: quote.price,
    marketCap,
    figures,
    statementRate: rate,
    items: [
      ...peerItems(figures.peers, sector),
      ...fundamentalItems({ sector, roe: ratios.roe, debtToEquity: ratios.debtToEquity, quarterProfitGrowth: ratios.earningsQuarterlyGrowth }, figures),
    ],
    headlines: news.map((n) => ({ title: n.title, url: n.link, date: n.publishedAt.slice(0, 10) })),
  };
}

