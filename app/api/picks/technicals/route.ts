import { NextRequest, NextResponse } from "next/server";
import { isSymbol, portfolioSymbol } from "@/lib/portfolio/symbols";
import { analyse } from "@/lib/picks/technicals";
import { dailyPrices } from "@/lib/technical/prices";

/** `?symbol=ABC`: moving averages, RSI, levels and chart series for one company. No AI. */
export async function GET(request: NextRequest) {
  const symbol = portfolioSymbol(request.nextUrl.searchParams.get("symbol") ?? "");
  if (!isSymbol(symbol)) return NextResponse.json({ error: "Unknown symbol" }, { status: 400 });
  const history = await dailyPrices(symbol);
  if (!history.length) return NextResponse.json({ error: "Price history is unavailable right now. Try again shortly." }, { status: 502 });
  return NextResponse.json(analyse(history, new Date()));
}
