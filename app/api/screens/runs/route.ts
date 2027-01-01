import { NextRequest, NextResponse } from "next/server";
import type { Space } from "@/lib/accounts/space";
import { limitReached, problemWith, takeOne, usageOf } from "@/lib/accounts/usage";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";
import { researchJobs } from "@/lib/equity/deps";
import { researchCompany } from "@/lib/equity/run";
import { baseSymbol } from "@/lib/equity/symbol";
import { companyToCheck } from "@/lib/portfolio/deps";
import { cleanSymbols } from "@/lib/portfolio/symbols";
import { MOST_AT_ONCE, QUEUE_KINDS, split, type QueueKind, type QueueStatus } from "@/lib/screener/analyse";
import { savedReports } from "@/lib/screener/saved-reports";
import { analyzeStock } from "@/lib/sentiment/analyze";
import { prismaDeps } from "@/lib/sentiment/deps";
import { jobs } from "@/lib/sentiment/jobs";
import { runAllowed } from "@/lib/sentiment/run-access";

const SWITCH = { sentiment: "SENTIMENT_RUN_ENABLED", research: "EQUITY_RUN_ENABLED" } as const;

const allowed = (request: NextRequest, kind: QueueKind, method: "GET" | "POST") =>
  runAllowed(process.env, { host: request.headers.get("host"), origin: request.headers.get("origin"), method }, SWITCH[kind]);

const kindIn = (body: unknown): QueueKind | undefined => QUEUE_KINDS.find((k) => k === (body as { kind?: unknown } | null)?.kind);

const waitingFor = ({ owner }: Space) => [...jobs.all(owner), ...researchJobs.all(owner)].filter((j) => j.state === "queued").length;

/** What may be started here, how the queues are going, and how many companies are left this month. */
export async function GET(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  try {
    const canRun = { sentiment: allowed(request, "sentiment", "GET"), research: allowed(request, "research", "GET") };
    const { used, limit } = await usageOf(prisma, space.owner);
    const status: QueueStatus = {
      canRun,
      jobs: { sentiment: canRun.sentiment ? jobs.all(space.owner) : [], research: canRun.research ? researchJobs.all(space.owner) : [] },
      left: limit === null ? null : Math.max(0, limit - used - waitingFor(space)),
    };
    return NextResponse.json(status);
  } catch (error) {
    console.error("[/api/screens/runs] could not read the queues:", error);
    return NextResponse.json({ error: "The runs could not be read just now." }, { status: 502 });
  }
}

/** Queues `{kind, symbols}`, leaving out those with a fresh report. This spends AI credit, so see runAllowed before changing the guard. */
export async function POST(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  const body = (await request.json().catch(() => null)) as { kind?: unknown; symbols?: unknown } | null;
  const kind = kindIn(body);
  if (!kind) return NextResponse.json({ error: "Choose Sentiment or Research." }, { status: 400 });
  if (!allowed(request, kind, "POST")) return NextResponse.json({ error: `Running ${kind} is switched off here.` }, { status: 403 });
  const symbols = cleanSymbols(Array.isArray(body?.symbols) ? body.symbols : []);
  if (!symbols.length) return NextResponse.json({ error: "Choose at least one company." }, { status: 400 });
  if (symbols.length > MOST_AT_ONCE) return NextResponse.json({ error: `Choose at most ${MOST_AT_ONCE} companies.` }, { status: 400 });

  try {
    const saved = await savedReports(space.owner, symbols);
    const { start, fresh } = split(kind, symbols.map((symbol) => ({ symbol, ...saved.get(symbol)! })), Date.now());
    if (start.length) {
      const problem = await problemWith(prisma, space.owner, start.length + waitingFor(space));
      if (problem) return NextResponse.json({ error: problem }, { status: 429 });
    }

    // Counted when its turn comes, so a restart loses the queue and nothing of the month's allowance.
    const turn = async (symbol: string, work: (company: NonNullable<Awaited<ReturnType<typeof companyToCheck>>>) => Promise<void>) => {
      const usage = await takeOne(prisma, space, kind, symbol);
      await usage.wrap(async () => {
        const company = await companyToCheck(symbol);
        if (!company) throw new Error(`Yahoo Finance does not know ${symbol}.`);
        await work(company);
      })();
    };
    const started = start.filter((symbol) =>
      kind === "sentiment"
        ? jobs.add(symbol, (onProgress) => turn(symbol, async (company) => void (await analyzeStock(company.symbol, prismaDeps(space), { onProgress }))), space.owner)
        : researchJobs.add(symbol, (onProgress) => turn(symbol, (company) => researchCompany(space, baseSymbol(symbol), company, onProgress)), space.owner)
    );
    return NextResponse.json({ started, fresh }, { status: 202 });
  } catch (error) {
    const full = limitReached(error);
    if (full) return full;
    console.error("[/api/screens/runs] could not start:", error);
    return NextResponse.json({ error: "The runs could not start. Is the database running?" }, { status: 502 });
  }
}

/** Takes the companies that have not begun out of the queue: `{kind}`. */
export async function DELETE(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  const kind = kindIn(await request.json().catch(() => null));
  if (!kind) return NextResponse.json({ error: "Choose Sentiment or Research." }, { status: 400 });
  // Not the POST guard's business: stopping spends nothing, and only the owner's own queue is touched.
  return NextResponse.json({ stopped: (kind === "sentiment" ? jobs : researchJobs).stopWaiting(space.owner) });
}
