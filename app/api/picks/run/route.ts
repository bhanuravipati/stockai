import { NextRequest, NextResponse } from "next/server";
import { cleanSymbols } from "@/lib/portfolio/symbols";
import { MAX_FINALISTS } from "@/lib/picks/finalists";
import { readFunnel } from "@/lib/picks/funnel-schema";
import { RESEARCH_OFF, startedResponse } from "@/lib/picks/run-response";
import { mayResearch, mayRun, pickRuns, snapshotCompanies } from "@/lib/picks/run-deps";

const MAX_INSTRUCTIONS = 500;

/** Starts a run for up to 10 companies. `{symbols, instructions, mode, funnel}` in, `{runId}` out. */
export async function POST(request: NextRequest) {
  if (!mayRun(request, "POST")) return NextResponse.json({ error: "Research runs can only be started on this computer." }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { symbols?: unknown; instructions?: unknown; mode?: unknown; funnel?: unknown } | null;
  const mode = body?.mode === "research" ? "research" : "sample";
  if (mode === "research" && !mayResearch(request, "POST")) return NextResponse.json({ error: RESEARCH_OFF }, { status: 403 });
  const symbols = cleanSymbols(Array.isArray(body?.symbols) ? body.symbols : []).slice(0, MAX_FINALISTS);
  const instructions = typeof body?.instructions === "string" ? body.instructions.trim().slice(0, MAX_INSTRUCTIONS) : "";

  const companies = symbols.length ? await snapshotCompanies(symbols) : [];
  if (!companies.length) return NextResponse.json({ error: "Choose at least one company." }, { status: 400 });

  return startedResponse(() => pickRuns.start(companies, instructions, mode, readFunnel(body?.funnel)));
}
