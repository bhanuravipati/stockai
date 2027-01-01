/** Who a screen is run over, for both screen routes. Server only. */
import { after, NextResponse, type NextRequest } from "next/server";
import { closeMissed } from "@/lib/market-clock";
import { usesReports, withScores } from "@/lib/picks/report-metrics";
import { mayRun } from "@/lib/picks/run-deps";
import { latestScores } from "@/lib/picks/run-store";
import { readUniverse, refreshIfDue } from "@/lib/screener-universe";
import type { PeerFetchResult } from "@/lib/yfinance";
import { compileScreen, type ScreenPlan } from "./evaluator";
import { industriesIn, readChoice, type Choice } from "./families";

const MAX_QUERY_LENGTH = 500;

export interface Chosen {
  query: string;
  plan: ScreenPlan;
  /** The industry filter, from `in` and `only`. */
  choice: Choice;
  /** Everyone the conditions are asked of: the whole list, or one sector or the chosen industries. */
  universe: PeerFetchResult[];
  scores: Awaited<ReturnType<typeof latestScores>> | null;
  dataAsOf: Date | null;
  pricesAsOf: Date | null;
}

/** The answer to give instead, when the query cannot be run. `owner` is whose reports the scores come from. */
export async function chooseCompanies(request: NextRequest, owner: string | null): Promise<Chosen | NextResponse> {
  const query = request.nextUrl.searchParams.get("q") ?? "";
  const refuse = (status: number, body: object) => NextResponse.json(body, { status });
  if (!query.trim()) return refuse(400, { error: "No query provided" });
  if (query.length > MAX_QUERY_LENGTH) return refuse(400, { error: `Query is too long (max ${MAX_QUERY_LENGTH} characters)` });

  const compiled = compileScreen(query);
  if (!compiled.ok) {
    const { message, start, end } = compiled.error;
    return refuse(400, { error: `${message} (at position ${start})`, position: { start, end } });
  }
  const { plan } = compiled;
  const needsReports = usesReports(plan.metricKeys);
  if (needsReports && !mayRun(request, "GET")) return refuse(403, { error: "Confidence Score and Fair Price Gap can only be used on this computer." });

  const { rows, dataAsOf, pricesAsOf } = await readUniverse();
  if (closeMissed(dataAsOf, Date.now())) after(refreshIfDue);
  if (rows.length === 0) return refuse(503, { loading: true, error: "The list of companies is being built. Try again in about a minute." });

  const { sector } = plan;
  const choice = readChoice(request.nextUrl.searchParams.get("in"), request.nextUrl.searchParams.get("only"));
  const industries = industriesIn(choice);
  const universe = rows.filter((r) => (!sector || r.sector === sector.yahooSector) && (!industries || industries.has(r.industry ?? "")));
  const scores = needsReports ? await latestScores(owner) : null;
  return { query, plan, choice, universe: scores ? withScores(universe, scores) : universe, scores, dataAsOf, pricesAsOf };
}
