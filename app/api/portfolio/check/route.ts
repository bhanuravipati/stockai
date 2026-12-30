import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { giveBack, limitReached, take } from "@/lib/accounts/usage";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";
import { checkHealth } from "@/lib/portfolio/check";
import { checkDeps, companyToCheck, healthQueue, saveHealthReport } from "@/lib/portfolio/deps";
import { cleanSymbols } from "@/lib/portfolio/symbols";
import { runAllowed } from "@/lib/sentiment/run-access";

const allowed = (request: NextRequest, method: "GET" | "POST") =>
  runAllowed(process.env, { host: request.headers.get("host"), origin: request.headers.get("origin"), method }, "PORTFOLIO_RUN_ENABLED");

/** Whether this visitor may start checks, and how the ones under way are going. */
export async function GET(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  const canRun = allowed(request, "GET");
  const symbols = cleanSymbols((request.nextUrl.searchParams.get("symbols") ?? "").split(","));
  const jobs = canRun ? symbols.flatMap((s) => healthQueue.get(s, space.owner) ?? []) : [];
  return NextResponse.json({ canRun, jobs });
}

/** Queues a check for each company. This spends AI credit, so see runAllowed before changing the guard. */
export async function POST(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!allowed(request, "POST")) {
    return NextResponse.json({ error: "Health checks are switched off here." }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { symbols?: unknown } | null;
  const symbols = cleanSymbols(Array.isArray(body?.symbols) ? body.symbols : []);
  if (!symbols.length) return NextResponse.json({ error: "Choose at least one company." }, { status: 400 });

  const going = (symbol: string) => ["queued", "running"].includes(healthQueue.get(symbol, space.owner)?.state ?? "");
  const wanted = symbols.filter((s) => !going(s));
  const ref = randomUUID();
  try {
    await take(prisma, space, "portfolio", ref, wanted);
  } catch (error) {
    const full = limitReached(error);
    if (full) return full;
    console.error("[/api/portfolio/check] could not count the companies:", error);
    return NextResponse.json({ error: "The checks could not start. Is the database running?" }, { status: 502 });
  }
  // The company is looked up inside the job, so one bad symbol fails its own row and not the whole request.
  const started = wanted.filter((symbol) =>
    healthQueue.add(symbol, async (onProgress) => {
      try {
        const company = await companyToCheck(symbol);
        if (!company) throw new Error(`Yahoo Finance does not know ${symbol}.`);
        await saveHealthReport(space, company.id, await checkHealth(company, checkDeps, onProgress));
      } catch (error) {
        await giveBack(prisma, ref, [symbol]);
        throw error;
      }
    }, space.owner)
  );
  await giveBack(prisma, ref, wanted.filter((s) => !started.includes(s)));
  return NextResponse.json({ started }, { status: 202 });
}
