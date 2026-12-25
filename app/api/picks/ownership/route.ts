import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isSymbol, portfolioSymbol } from "@/lib/portfolio/symbols";
import { getOwnership, mapWithConcurrency } from "@/lib/yfinance";

/** Three for each of the ten industries the page allows. */
const MAX_SYMBOLS = 30;

/** Who holds the shares of the companies in the compare tables. Shown, never ranked. */
export async function GET(request: NextRequest) {
  const asked = (request.nextUrl.searchParams.get("symbols") ?? "").split(",").map(portfolioSymbol).filter(isSymbol);
  const symbols = [...new Set(asked)].slice(0, MAX_SYMBOLS);
  // The snapshot knows which exchange each was read from. Others use the saved company's exchange.
  const rows = await prisma.screenerMetric
    .findMany({ where: { symbol: { in: symbols } }, select: { symbol: true, yahooTicker: true } })
    .catch(() => []);
  const tickers = new Map(rows.map((r) => [r.symbol, r.yahooTicker]));
  const saved = await prisma.company
    .findMany({ where: { symbol: { in: symbols.filter((s) => !tickers.has(s)) } }, select: { symbol: true, exchange: true } })
    .catch(() => []);
  const exchanges = new Map(saved.map((c) => [c.symbol, c.exchange]));
  const found = await mapWithConcurrency(symbols, 3, async (symbol) => {
    return [symbol, await getOwnership(tickers.get(symbol) ?? symbol, exchanges.get(symbol))] as const;
  });
  return NextResponse.json({ ownership: Object.fromEntries(found) });
}
