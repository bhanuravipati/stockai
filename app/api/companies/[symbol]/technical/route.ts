import { NextRequest, NextResponse } from "next/server";
import { isSymbol, portfolioSymbol } from "@/lib/portfolio/symbols";
import { analyse, finished, type Technical } from "@/lib/technical/analyse";
import { dailyPrices } from "@/lib/technical/prices";
import type { Bar } from "@/lib/technical/rules";
import { getMarketSeries } from "@/lib/yfinance";

export interface TechnicalResponse extends Technical { bars: Bar[] }

const NIFTY = "^NSEI";

/** Daily prices with everything the Technical tab says about them. No AI. */
export async function GET(_: NextRequest, { params }: { params: Promise<{ symbol: string }> }) {
  const symbol = portfolioSymbol((await params).symbol);
  if (!isSymbol(symbol)) return NextResponse.json({ error: "Unknown symbol" }, { status: 400 });
  const [bars, market] = await Promise.all([dailyPrices(symbol, { newest: true }), getMarketSeries([NIFTY], 6 * 365)]);
  if (!bars.length) return NextResponse.json({ error: "Price history is unavailable right now. Try again shortly." }, { status: 502 });
  return NextResponse.json({ ...analyse(finished(bars, Date.now()), market[NIFTY]), bars } satisfies TechnicalResponse);
}
