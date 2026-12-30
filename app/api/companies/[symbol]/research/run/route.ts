import { documentsRoot, uploadedFolder } from "@/lib/equity/documents";
import { baseSymbol } from "@/lib/equity/symbol";
import { NextRequest, NextResponse } from "next/server";
import { limitReached, takeOne } from "@/lib/accounts/usage";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";
import { researchJobs, saveReport, todayInIndia } from "@/lib/equity/deps";
import { runEquityResearch } from "@/lib/equity/research";
import { resolveCompany } from "@/lib/queries";
import { companyForRun } from "@/lib/sentiment/company";
import { runAllowed } from "@/lib/sentiment/run-access";

type Context = { params: Promise<{ symbol: string }> };

const allowed = (request: NextRequest, method: "GET" | "POST") =>
  runAllowed(process.env, { host: request.headers.get("host"), origin: request.headers.get("origin"), method }, "EQUITY_RUN_ENABLED");

/** Whether this visitor may start research, and how this company's run is going. */
export async function GET(request: NextRequest, { params }: Context) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  const { symbol } = await params;
  const canRun = allowed(request, "GET");
  return NextResponse.json({ canRun, job: canRun ? researchJobs.get(symbol, space.owner) : null });
}

/** Starts a research run. This spends AI credit, so see runAllowed before changing the guard. */
export async function POST(request: NextRequest, { params }: Context) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!allowed(request, "POST")) {
    return NextResponse.json({ error: "Running research is switched off here." }, { status: 403 });
  }
  try {
    const symbol = baseSymbol((await params).symbol);
    const company = await companyForRun(symbol, {
      find: (s) => prisma.company.findUnique({ where: { symbol: s } }),
      resolve: async (s) => (await resolveCompany(s)).company,
    });
    if (!company) return NextResponse.json({ error: `Unknown company ${symbol}` }, { status: 404 });

    const usage = await takeOne(prisma, space, "research", symbol);
    const started = researchJobs.start(symbol, usage.wrap(async (onProgress) => {
      const docsDir = await uploadedFolder(documentsRoot(space.owner), symbol);
      const input = { symbol, name: company.name, exchange: company.exchange, sector: company.sector, industry: null, today: todayInIndia(), docsDir };
      await saveReport(space, company.id, await runEquityResearch(input, { onProgress, docsRoot: documentsRoot(space.owner) }));
    }), space.owner);
    if ("busy" in started) {
      await usage.undo();
      return NextResponse.json({ error: `${started.busy} is being researched. Wait for it to finish.` }, { status: 409 });
    }
    return NextResponse.json(started, { status: 202 });
  } catch (error) {
    const full = limitReached(error);
    if (full) return full;
    console.error("[/api/research/run] Error:", error);
    return NextResponse.json({ error: "Could not start the research" }, { status: 500 });
  }
}
