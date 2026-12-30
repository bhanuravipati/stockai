import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { searchListings } from "@/lib/listings";
import { readListings } from "@/lib/screener-universe";
import { searchStocks } from "@/lib/yfinance";

const LIMIT = 10;

/** Every listed company from memory; then companies someone opened before; then Yahoo, for one listed since the last refresh. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim().slice(0, 100) ?? "";
  if (!q) return NextResponse.json({ results: [] });
  const answer = (results: { symbol: string; name: string; exchange: string; sector: string | null }[]) =>
    NextResponse.json({ results: results.map(({ symbol, name, exchange, sector }) => ({ symbol, name, exchange, sector, logoUrl: null, type: "Equity" })) });

  try {
    const listed = searchListings(await readListings(), q, LIMIT);
    if (listed.length) return answer(listed);
  } catch (error) {
    console.error("[search] the company list could not be read:", error);
  }
  try {
    const opened = await prisma.company.findMany({
      where: { OR: [{ symbol: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }] },
      take: LIMIT,
    });
    if (opened.length) return answer(opened);
    return answer((await searchStocks(q)).map((r) => ({ ...r, exchange: r.exchange || "NSE", sector: null })));
  } catch (error) {
    console.error("[search] failed:", error);
    return NextResponse.json({ results: [], error: "Search encountered an issue" });
  }
}
