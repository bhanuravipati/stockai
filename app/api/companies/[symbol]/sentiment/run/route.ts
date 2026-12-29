import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { resolveCompany } from "@/lib/queries";
import { companyForRun } from "@/lib/sentiment/company";
import { analyzeStock } from "@/lib/sentiment/analyze";
import { prismaDeps } from "@/lib/sentiment/deps";
import { jobs } from "@/lib/sentiment/jobs";
import { isRecent, runAllowed } from "@/lib/sentiment/run-access";
import type { Report } from "@/lib/sentiment/types";

type Context = { params: Promise<{ symbol: string }> };

const allowed = (request: NextRequest, method: "GET" | "POST") =>
  runAllowed(process.env, {
    host: request.headers.get("host"),
    origin: request.headers.get("origin"),
    method,
  });

/** Whether this visitor may start a run, and how this company's run is going. */
export async function GET(request: NextRequest, { params }: Context) {
  const { symbol } = await params;
  const canRun = allowed(request, "GET");
  return NextResponse.json({ canRun, job: canRun ? jobs.get(symbol) : null });
}

/** Starts an analysis. This spends AI credit, so see runAllowed before changing the guard. */
export async function POST(request: NextRequest, { params }: Context) {
  if (!allowed(request, "POST")) {
    return NextResponse.json({ error: "Running an analysis is switched off here." }, { status: 403 });
  }
  try {
    const symbol = (await params).symbol.toUpperCase();
    const company = await companyForRun(symbol, {
      find: (s) => prisma.company.findUnique({ where: { symbol: s } }),
      resolve: async (s) => (await resolveCompany(s)).company,
    });
    if (!company) return NextResponse.json({ error: `Unknown company ${symbol}` }, { status: 404 });

    const { again } = (await request.json().catch(() => ({}))) as { again?: boolean };
    if (!again) {
      const latest = await prisma.sentimentReport.findFirst({
        where: { companyId: company.id },
        orderBy: { createdAt: "desc" },
      });
      if (isRecent((latest?.report as unknown as Report | undefined) ?? null, new Date())) {
        return NextResponse.json({ recent: true });
      }
    }

    const started = jobs.start(symbol, async (onProgress) => {
      await analyzeStock(symbol, prismaDeps(), { onProgress });
    });
    if ("busy" in started) {
      return NextResponse.json(
        { error: `${started.busy} is being analysed. Wait for it to finish.`, symbol: started.busy },
        { status: 409 }
      );
    }
    return NextResponse.json(started, { status: 202 });
  } catch (error) {
    console.error("[/api/sentiment/run] Error:", error);
    return NextResponse.json({ error: "Could not start the analysis" }, { status: 500 });
  }
}
