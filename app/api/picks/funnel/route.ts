import { after, NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { buildFunnel } from "@/lib/picks/funnel";
import { usesReports, withScores } from "@/lib/picks/report-metrics";
import { mayRun } from "@/lib/picks/run-deps";
import { latestScores } from "@/lib/picks/run-store";
import { readUniverse } from "@/lib/picks/universe";
import { compileScreen } from "@/lib/screener";
import { isSnapshotStale, refreshUniverse } from "@/lib/screener-universe";

const MAX_QUERY_LENGTH = 500;

const refreshLater = () =>
  after(() => refreshUniverse("full", { includeGrowth: true }).catch((e) => console.error("[picks] refresh failed:", e)));

/** Every company that passes the screen, ranked within its industry. No AI and no paging. */
export async function GET(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  const query = request.nextUrl.searchParams.get("q") ?? "";
  if (!query.trim()) return NextResponse.json({ error: "No query provided" }, { status: 400 });
  if (query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json({ error: `Query is too long (max ${MAX_QUERY_LENGTH} characters)` }, { status: 400 });
  }
  const compiled = compileScreen(query);
  if (!compiled.ok) {
    const { message, start, end } = compiled.error;
    return NextResponse.json({ error: `${message} (at position ${start})`, position: { start, end } }, { status: 400 });
  }
  const needsReports = usesReports(compiled.plan.metricKeys);
  if (needsReports && !mayRun(request, "GET")) {
    return NextResponse.json({ error: "Confidence Score and Fair Price Gap can only be used on this computer." }, { status: 403 });
  }

  try {
    const { rows, dataAsOf } = await readUniverse();
    if (rows.length === 0) {
      refreshLater();
      return NextResponse.json({ loading: true, error: "The market snapshot is still loading. Try again in a few minutes." }, { status: 503 });
    }
    if (isSnapshotStale(dataAsOf)) refreshLater();
    const scores = needsReports ? await latestScores(space.owner) : null;
    return NextResponse.json({
      ...buildFunnel(scores ? withScores(rows, scores) : rows, compiled.plan),
      researched: scores ? rows.filter((r) => scores.has(r.symbol)).length : null,
      dataAsOf: dataAsOf?.toISOString() ?? null,
    });
  } catch (error) {
    console.error(`[/api/picks/funnel] Error for query="${query}":`, error);
    return NextResponse.json({ error: "Screener data is temporarily unavailable. Try again shortly." }, { status: 502 });
  }
}
