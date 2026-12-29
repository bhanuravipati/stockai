/** The database and the Python agent, wired up for the run routes. */
import type { NextRequest } from "next/server";
import { agentRunner } from "@/lib/agents/run-agent";
import { prisma } from "@/lib/db";
import { todayInIndia } from "@/lib/equity/deps";
import { runAllowed } from "@/lib/sentiment/run-access";
import { readCompanyOutput, runsRoot } from "./disk";
import { prepareCompany } from "./prepare";
import { PICK_QUESTIONS } from "./questions";
import { hasRequired } from "./document-slots";
import { createRuns, type RunDeps, type StartCompany } from "./run";
import { runStore } from "./run-store";
import { listUploads, uploadsRoot } from "./uploads";

const sample = agentRunner("picks", "picks_agent", 10);
const research = agentRunner("picks", "picks_agent", 120, ["research"]);

export const hasAnnualReport = async (symbol: string) => hasRequired(await listUploads(uploadsRoot(), symbol));

const deps: RunDeps = {
  hasAnnualReport,
  // The pause lets the sample's run screen be watched.
  spawn: (mode) => (mode === "research" ? research : (stdin, onLine) => { process.env.PICKS_SAMPLE_DELAY ??= "1.5"; return sample(stdin, onLine); }),
  today: () => todayInIndia(),
  questions: PICK_QUESTIONS,
  prepare: prepareCompany,
  async readOutput(runId, symbol) {
    const output = (await readCompanyOutput(runsRoot(), runId, symbol))?.output;
    return output && output.model !== "sample" ? output : null;
  },
  store: runStore,
};

const globalForRuns = globalThis as unknown as { pickRuns?: ReturnType<typeof createRuns> };
/** Kept on globalThis so a dev-server reload does not forget a paid run. */
export const pickRuns = (globalForRuns.pickRuns ??= createRuns(deps));

const allowed = (env: Record<string, string | undefined>, request: NextRequest, method: "GET" | "POST") =>
  runAllowed(env, { host: request.headers.get("host"), origin: request.headers.get("origin"), method }, "PICKS_RUN_ENABLED");

/** Looking, and sample runs, spend nothing: only the this-machine and same-origin rules apply. */
export const mayRun = (request: NextRequest, method: "GET" | "POST") => allowed({ PICKS_RUN_ENABLED: "true" }, request, method);

/** Real research spends AI credit, so it also needs PICKS_RUN_ENABLED=true. */
export const mayResearch = (request: NextRequest, method: "GET" | "POST") => allowed(process.env, request, method);

/** Names and industries from the market snapshot. A symbol it does not hold is left out. */
export async function snapshotCompanies(symbols: string[]): Promise<StartCompany[]> {
  const rows = await prisma.screenerMetric.findMany({ where: { symbol: { in: symbols } } });
  const bySymbol = new Map(rows.map((r) => [r.symbol, r]));
  return symbols.flatMap((symbol) => {
    const row = bySymbol.get(symbol);
    if (!row) return [];
    return [{ symbol, exchange: row.yahooTicker.endsWith(".BO") ? ("BSE" as const) : ("NSE" as const), name: row.name, sector: row.sector, industry: row.industry }];
  });
}
