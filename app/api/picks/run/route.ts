import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { cleanSymbols } from "@/lib/portfolio/symbols";
import { needsAnnualReport } from "@/lib/picks/document-slots";
import { MAX_FINALISTS } from "@/lib/picks/finalists";
import { readFunnel } from "@/lib/picks/funnel-schema";
import { RESEARCH_OFF, startedResponse } from "@/lib/picks/run-response";
import { recentRuns } from "@/lib/picks/run-store";
import { hasAnnualReport, mayResearch, mayRun, pickRuns, snapshotCompanies } from "@/lib/picks/run-deps";

const MAX_INSTRUCTIONS = 500;

/** Earlier research runs, newest first. Sample runs are not kept, so they are not here. */
export async function GET(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!mayRun(request, "GET")) return NextResponse.json({ error: "Research runs can only be seen on this computer." }, { status: 403 });
  try {
    const runs = await recentRuns(space.owner);
    // A run the server lost in a restart is still saved as running; get() knows better.
    return NextResponse.json({
      runs: await Promise.all(runs.map(async (run) => (run.status === "running" ? { ...run, status: (await pickRuns.get(run.id, space.owner))?.status ?? "stopped" } : run))),
    });
  } catch (error) {
    console.error("[picks] could not list the runs:", error);
    return NextResponse.json({ error: "Earlier runs could not be read. Is the database running?" }, { status: 502 });
  }
}

/** Starts a run for up to 10 companies. Research needs an annual report for each; a sample needs no files. `{symbols, instructions, mode, funnel}` in, `{runId}` out. */
export async function POST(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!mayRun(request, "POST")) return NextResponse.json({ error: "Research runs can only be started on this computer." }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { symbols?: unknown; instructions?: unknown; mode?: unknown; funnel?: unknown } | null;
  const mode = body?.mode === "research" ? "research" : "sample";
  if (mode === "research" && !mayResearch(request, "POST")) return NextResponse.json({ error: RESEARCH_OFF }, { status: 403 });
  const symbols = cleanSymbols(Array.isArray(body?.symbols) ? body.symbols : []).slice(0, MAX_FINALISTS);
  const instructions = typeof body?.instructions === "string" ? body.instructions.trim().slice(0, MAX_INSTRUCTIONS) : "";

  const companies = symbols.length ? await snapshotCompanies(symbols) : [];
  if (!companies.length) return NextResponse.json({ error: "Choose at least one company." }, { status: 400 });

  if (mode === "research") {
    const added = await Promise.all(companies.map((c) => hasAnnualReport(c.symbol, space.owner)));
    const without = companies.filter((_, i) => !added[i]).map((c) => c.name);
    if (without.length) return NextResponse.json({ error: needsAnnualReport(without) }, { status: 400 });
  }

  return startedResponse(() => pickRuns.start(space, companies, instructions, mode, readFunnel(body?.funnel)));
}
