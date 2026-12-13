import {
  getCompanyInfo,
  getFinancialRatios,
  getPeerComparison,
  getQuote,
} from "@/lib/yfinance";
import type { NumbersInput } from "./numbers";

/** Everything the reality pillar needs from Yahoo. Null when there is no quote at all. */
export async function fetchNumbers(symbol: string, exchange: string): Promise<NumbersInput | null> {
  const quote = await getQuote(symbol, exchange);
  if (!quote) return null;

  const [info, ratios, peers] = await Promise.all([
    getCompanyInfo(symbol, exchange),
    getFinancialRatios(symbol, exchange),
    getPeerComparison(symbol, exchange),
  ]);

  return {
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
  };
}
