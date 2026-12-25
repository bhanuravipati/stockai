import { NextRequest, NextResponse } from "next/server";
import { agentRunner, failure } from "@/lib/agents/run-agent";
import { todayInIndia } from "@/lib/equity/deps";
import { DocumentsReportSchema } from "@/lib/picks/documents-schema";
import { mayRun, snapshotCompanies } from "@/lib/picks/run-deps";
import { takeTurns } from "@/lib/picks/take-turns";
import { isSymbol, portfolioSymbol } from "@/lib/portfolio/symbols";

/** Two searches at once; more wait their turn, also when they come from another tab. */
const inTurn = takeTurns("documents-search", 2);
const runDocumentsAgent = agentRunner("picks", "picks_agent.documents", 10);

type Outcome = { status: number; body: unknown };

const globalForDocs = globalThis as unknown as {
  pickDocumentsInFlight?: Map<string, Promise<Outcome>>;
};
/** Kept on globalThis so a dev-server reload does not forget an active search. */
const inFlight = (globalForDocs.pickDocumentsInFlight ??= new Map<string, Promise<Outcome>>());

async function runForCompany(company: {
  symbol: string;
  name: string;
  exchange: "NSE" | "BSE";
}): Promise<Outcome> {
  try {
    const stdin = JSON.stringify({
      symbol: company.symbol,
      name: company.name,
      exchange: company.exchange,
      today: todayInIndia(),
    });
    const { code, stdout, stderr } = await runDocumentsAgent(stdin);
    if (code !== 0) {
      return { status: 502, body: { error: failure(stderr, code) } };
    }

    let raw: unknown;
    try {
      raw = JSON.parse(stdout);
    } catch {
      return { status: 502, body: { error: "The documents agent returned invalid JSON." } };
    }

    const parsed = DocumentsReportSchema.safeParse(raw);
    if (!parsed.success) {
      return { status: 502, body: { error: "The documents agent returned an unexpected format." } };
    }

    return { status: 200, body: parsed.data };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not run the documents search.";
    return { status: 502, body: { error: message } };
  }
}

export async function POST(request: NextRequest) {
  if (!mayRun(request, "POST")) {
    return NextResponse.json(
      { error: "Document searches can only be started from this machine." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawSymbol =
    body && typeof body === "object" && "symbol" in body
      ? (body as { symbol?: unknown }).symbol
      : undefined;
  const symbol = typeof rawSymbol === "string" ? portfolioSymbol(rawSymbol) : "";
  if (!isSymbol(symbol)) {
    return NextResponse.json({ error: "Invalid symbol." }, { status: 400 });
  }

  const [company] = await snapshotCompanies([symbol]);
  if (!company) {
    return NextResponse.json({ error: "Company not found in the market snapshot." }, { status: 400 });
  }

  // The same company asked for twice shares one search.
  let promise = inFlight.get(symbol);
  if (!promise) {
    promise = inTurn(() => runForCompany(company)).finally(() => {
      inFlight.delete(symbol);
    });
    inFlight.set(symbol, promise);
  }

  const outcome = await promise;
  return NextResponse.json(outcome.body, { status: outcome.status });
}
