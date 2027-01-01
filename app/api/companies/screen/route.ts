import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { evaluateRow } from "@/lib/screener";
import { chooseCompanies } from "@/lib/screener/choose";
import { nameOf } from "@/lib/screener/families";
import { stripInternal } from "@/lib/yfinance";

// The answer comes from memory. A refresh, when one was missed, goes on after it is sent.
export const maxDuration = 300;

const PAGE_SIZE = 50;

export async function GET(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  const pageParam = Number(request.nextUrl.searchParams.get("page") ?? "1");
  const page = Number.isFinite(pageParam) && pageParam >= 1 ? Math.floor(pageParam) : 1;

  try {
    const chosen = await chooseCompanies(request, space.owner);
    if (chosen instanceof NextResponse) return chosen;
    const { query, plan, choice, universe, scores, dataAsOf, pricesAsOf } = chosen;
    const { sector } = plan;

    const matches = universe
      .filter((c) => evaluateRow(plan.rowAst, c))
      .sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0));

    const totalMatches = matches.length;
    const totalPages = Math.max(1, Math.ceil(totalMatches / PAGE_SIZE));
    const companies = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(stripInternal);

    const smallest = Math.min(...universe.map((c) => c.marketCap ?? Infinity));
    const worth = Number.isFinite(smallest) ? ` worth ₹${Math.floor(smallest / 1e7).toLocaleString("en-IN")} Cr or more` : "";
    const universeDescription = `${universe.length.toLocaleString("en-IN")} ${sector ? `${sector.label} ` : ""}companies${choice.families.length ? ` in ${nameOf(choice)}` : ""}${worth}`;

    return NextResponse.json({
      query,
      sector: plan.sector?.key,
      companies,
      page,
      pageSize: PAGE_SIZE,
      totalMatches,
      totalPages,
      universeSize: universe.length,
      universeDescription,
      researched: scores ? universe.filter((c) => scores.has(c.symbol)).length : null,
      dataAsOf: dataAsOf?.toISOString() ?? null,
      pricesAsOf: pricesAsOf?.toISOString() ?? null,
    });
  } catch (error) {
    console.error("[/api/companies/screen] failed:", error);
    return NextResponse.json(
      { error: "Screener data is temporarily unavailable. Try again shortly." },
      { status: 502 }
    );
  }
}
