import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { mayRun } from "@/lib/picks/run-deps";
import { evaluateRow } from "@/lib/screener";
import { BOARD_SIZE, type AnalyseBoard } from "@/lib/screener/analyse";
import { chooseCompanies } from "@/lib/screener/choose";
import { savedReports } from "@/lib/screener/saved-reports";

export const maxDuration = 300;

/** The companies a screen finds, with what Sentiment, Research and Ready to Buy last said about each. No AI. */
export async function GET(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  try {
    const chosen = await chooseCompanies(request, space.owner);
    if (chosen instanceof NextResponse) return chosen;
    const { plan, universe } = chosen;
    const matches = universe.filter((c) => evaluateRow(plan.rowAst, c)).sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0));
    const shown = matches.slice(0, BOARD_SIZE);
    const reports = await savedReports(space.owner, shown.map((c) => c.symbol));
    const metricKeys = [...new Set(["marketCap", ...plan.metricKeys])];
    const seesPicks = mayRun(request, "GET");
    const board: AnalyseBoard = {
      totalMatches: matches.length,
      metricKeys,
      companies: shown.map((c) => {
        const saved = reports.get(c.symbol)!;
        const figure = (key: string) => { const value = (c as unknown as Record<string, unknown>)[key]; return typeof value === "number" ? value : null; };
        return { symbol: c.symbol, name: c.name, industry: c.industry ?? null, figures: Object.fromEntries(metricKeys.map((key) => [key, figure(key)])), ...saved, picks: seesPicks ? saved.picks : null };
      }),
    };
    return NextResponse.json(board);
  } catch (error) {
    console.error("[/api/screens/board] failed:", error);
    return NextResponse.json({ error: "The companies could not be read just now. Is the database running?" }, { status: 502 });
  }
}
