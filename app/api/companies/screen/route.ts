import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { after } from "next/server";
import { usesReports, withScores } from "@/lib/picks/report-metrics";
import { mayRun } from "@/lib/picks/run-deps";
import { latestScores } from "@/lib/picks/run-store";
import { compileScreen, evaluateRow } from "@/lib/screener";
import { closeMissed } from "@/lib/market-clock";
import { readUniverse, refreshIfDue } from "@/lib/screener-universe";
import { stripInternal, type PeerFetchResult } from "@/lib/yfinance";

// The answer comes from memory. A refresh, when one was missed, goes on after it is sent.
export const maxDuration = 300;

const MAX_QUERY_LENGTH = 500;
const PAGE_SIZE = 50;

export async function GET(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  const query = request.nextUrl.searchParams.get("q") ?? "";
  const pageParam = Number(request.nextUrl.searchParams.get("page") ?? "1");
  const page = Number.isFinite(pageParam) && pageParam >= 1 ? Math.floor(pageParam) : 1;

  if (!query.trim()) {
    return NextResponse.json({ error: "No query provided" }, { status: 400 });
  }
  if (query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json({ error: `Query is too long (max ${MAX_QUERY_LENGTH} characters)` }, { status: 400 });
  }

  const compiled = compileScreen(query);
  if (!compiled.ok) {
    return NextResponse.json(
      { error: `${compiled.error.message} (at position ${compiled.error.start})`, position: { start: compiled.error.start, end: compiled.error.end } },
      { status: 400 }
    );
  }

  const { plan } = compiled;
  const needsReports = usesReports(plan.metricKeys);
  if (needsReports && !mayRun(request, "GET")) {
    return NextResponse.json({ error: "Confidence Score and Fair Price Gap can only be used on this computer." }, { status: 403 });
  }

  try {
    const { rows, dataAsOf, pricesAsOf } = await readUniverse();
    if (closeMissed(dataAsOf, Date.now())) after(refreshIfDue);
    if (rows.length === 0) {
      return NextResponse.json({ loading: true, error: "The list of companies is being built. Try again in about a minute." }, { status: 503 });
    }
    const sector = plan.sector;
    let universe: PeerFetchResult[] = sector ? rows.filter((r) => r.sector === sector.yahooSector) : rows;

    const scores = needsReports ? await latestScores(space.owner) : null;
    if (scores) universe = withScores(universe, scores);

    const matches = universe
      .filter((c) => evaluateRow(plan.rowAst, c))
      .sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0));

    const totalMatches = matches.length;
    const totalPages = Math.max(1, Math.ceil(totalMatches / PAGE_SIZE));
    const companies = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(stripInternal);

    const smallest = Math.min(...universe.map((c) => c.marketCap ?? Infinity));
    const worth = Number.isFinite(smallest) ? ` worth ₹${Math.floor(smallest / 1e7).toLocaleString("en-IN")} Cr or more` : "";
    const universeDescription = `${universe.length.toLocaleString("en-IN")} ${sector ? `${sector.label} ` : ""}companies${worth}`;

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
    console.error(`[/api/companies/screen] Error for query="${query}":`, error);
    return NextResponse.json(
      { error: "Screener data is temporarily unavailable. Try again shortly." },
      { status: 502 }
    );
  }
}
