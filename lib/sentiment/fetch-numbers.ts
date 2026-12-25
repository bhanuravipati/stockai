import {
  getCompanyInfo,
  getFinancialRatios,
  getFxRateToInr,
  getIncomeStatement,
  getPeerComparison,
  getPriceHistory,
  getQuote,
} from "@/lib/yfinance";
import { latestYearProfit, statementRate } from "@/lib/money";
import { inRupees, pastPERatios, profitGrowthYears, type NumbersInput } from "./numbers";

/**
 * Year-end P/Es for the last five years; empty when either history is unavailable.
 * Yahoo often has no EPS for Indian annual results, so net profit over today's share count stands in
 * (prices are split-adjusted, so the two match; buybacks shift it slightly).
 */
export async function history(
  symbol: string,
  exchange: string,
  shares: number | undefined,
  labelledRate: number | null,
  /** In rupees, from the market value and P/E; shows whether the statements are in the labelled currency. */
  expectedProfit?: number
): Promise<Pick<NumbersInput, "pastPERatios" | "profitGrowthYears">> {
  if (labelledRate === null) return { pastPERatios: [] };
  try {
    const [statements, prices] = await Promise.all([
      getIncomeStatement(symbol, exchange),
      getPriceHistory(symbol, 5 * 365 + 30, exchange),
    ]);
    const rate = statementRate({ rate: labelledRate, profit: latestYearProfit(statements), expectedProfit }) ?? labelledRate;
    const annual = statements
      .filter((s) => s.periodType === "annual")
      .map((s) => {
        const perShare = s.dilutedEps ?? s.basicEps ?? (s.netIncome != null && shares ? s.netIncome / shares : undefined);
        return { date: s.date, eps: perShare == null ? undefined : perShare * rate };
      });
    const growth = profitGrowthYears(statements.filter((s) => s.periodType === "annual").map((s) => ({ date: s.date, netIncome: s.netIncome ?? undefined })));
    return {
      pastPERatios: pastPERatios(annual, prices.map((p) => ({ date: p.date.slice(0, 10), close: p.close }))),
      profitGrowthYears: growth,
    };
  } catch {
    return { pastPERatios: [] };
  }
}

/** Everything the reality pillar needs from Yahoo. Null when there is no quote at all. */
export async function fetchNumbers(symbol: string, exchange: string): Promise<NumbersInput | null> {
  const quote = await getQuote(symbol, exchange);
  if (!quote) return null;

  const [info, ratios, peers] = await Promise.all([
    getCompanyInfo(symbol, exchange),
    getFinancialRatios(symbol, exchange),
    getPeerComparison(symbol, exchange),
  ]);
  const shares = info?.marketCap && quote.price ? info.marketCap / quote.price : undefined;
  const rate = await getFxRateToInr(ratios.financialCurrency);
  const past = await history(symbol, exchange, shares, rate, info?.marketCap && ratios.peRatio ? info.marketCap / ratios.peRatio : undefined);

  return inRupees({
    sector: info?.sector,
    industry: info?.industry,
    marketCap: info?.marketCap,
    price: quote.price,
    twoHundredDayAverage: info?.twoHundredDayAverage,
    peRatio: ratios.peRatio,
    peerPeRatios: peers.companies
      .filter((c) => !c.isCurrent)
      .flatMap((c) => (c.peRatio != null && c.peRatio > 0 ? [c.peRatio] : [])),
    revenueGrowth: ratios.revenueGrowth,
    earningsGrowth: ratios.earningsGrowth,
    operatingCashflow: ratios.operatingCashflow,
    freeCashflow: ratios.freeCashflow,
    debtToEquity: ratios.debtToEquity,
    recommendationMean: ratios.recommendationMean,
    analystCount: ratios.numberOfAnalystOpinions,
    priceToBook: ratios.priceToBook,
    roe: ratios.roe,
    dividendYield: ratios.dividendYield,
    targetMeanPrice: ratios.targetMeanPrice,
    ...past,
  }, rate);
}
