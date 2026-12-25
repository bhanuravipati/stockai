import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isSymbol, portfolioSymbol } from "@/lib/portfolio/symbols";
import { longestHistory } from "@/lib/picks/history";
import { analyse } from "@/lib/picks/technicals";
import { getPriceHistory, getYahooTicker } from "@/lib/yfinance";

// Six years, so the monthly chart and its average have something to show.
const HISTORY_DAYS = 6 * 365;

/** `?symbol=ABC`: moving averages, RSI, levels and chart series for one company. No AI. */
export async function GET(request: NextRequest) {
  const symbol = portfolioSymbol(request.nextUrl.searchParams.get("symbol") ?? "");
  if (!isSymbol(symbol)) return NextResponse.json({ error: "Unknown symbol" }, { status: 400 });

  // The snapshot knows the Yahoo ticker; the saved company knows the exchange. Without either, NSE is assumed.
  const metric = await prisma.screenerMetric.findFirst({ where: { symbol }, select: { yahooTicker: true } }).catch(() => null);
  const company = metric ? null : await prisma.company.findUnique({ where: { symbol }, select: { exchange: true } }).catch(() => null);

  const ticker = metric?.yahooTicker ?? getYahooTicker(symbol, company?.exchange);
  const history = await longestHistory(ticker, (t) => getPriceHistory(t, HISTORY_DAYS));
  if (!history.length) return NextResponse.json({ error: "Price history is unavailable right now. Try again shortly." }, { status: 502 });

  return NextResponse.json(
    analyse(
      history.map((bar) => ({ ...bar, volume: bar.volume ?? 0 })),
      new Date(),
    ),
  );
}
