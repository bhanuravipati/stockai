import { prisma } from "@/lib/db";
import { longestHistory } from "@/lib/picks/history";
import { getPriceHistory, getYahooTicker } from "@/lib/yfinance";
import type { Bar } from "./rules";

/** Six years of daily prices, oldest first; empty when Yahoo has none or does not answer. `newest`: see `getPriceHistory`. */
export async function dailyPrices(symbol: string, { newest = false } = {}): Promise<Bar[]> {
  // The snapshot knows the Yahoo ticker; the saved company knows the exchange. Without either, NSE is assumed.
  const metric = await prisma.screenerMetric.findFirst({ where: { symbol }, select: { yahooTicker: true } }).catch(() => null);
  const company = metric ? null : await prisma.company.findUnique({ where: { symbol }, select: { exchange: true } }).catch(() => null);
  const ticker = metric?.yahooTicker ?? getYahooTicker(symbol, company?.exchange);
  const bars = await longestHistory(ticker, (t) => getPriceHistory(t, 6 * 365, undefined, { newest }));
  return bars.map(({ date, open, high, low, close, volume }) => ({ date, open, high, low, close, volume: volume ?? 0 }));
}
