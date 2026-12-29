import { NextRequest, NextResponse } from "next/server";
import { isRunId, readCompanyOutput, runsRoot } from "@/lib/picks/disk";
import { mayRun } from "@/lib/picks/run-deps";
import { readReport } from "@/lib/picks/run-store";
import { isSymbol, portfolioSymbol } from "@/lib/portfolio/symbols";

/** One company's saved research output from a run. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; symbol: string }> }
) {
  if (!mayRun(request, "GET")) {
    return NextResponse.json(
      { error: "Research reports can only be seen on this computer." },
      { status: 403 }
    );
  }
  const { id, symbol: rawSymbol } = await params;
  const symbol = portfolioSymbol(rawSymbol);
  if (!isRunId(id) || !isSymbol(symbol)) {
    return NextResponse.json({ error: "Report not found." }, { status: 404 });
  }
  const result = (await readReport(id, symbol)) ?? (await readCompanyOutput(runsRoot(), id, symbol));
  if (!result) {
    return NextResponse.json({ error: "Report not found." }, { status: 404 });
  }
  return NextResponse.json(result);
}
