import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { isRunId, livesOnDisk, readCompanyOutput, runsRoot } from "@/lib/picks/disk";
import { isOwnRun, mayRun, pickRuns } from "@/lib/picks/run-deps";
import { readReport } from "@/lib/picks/run-store";
import { isSymbol, portfolioSymbol } from "@/lib/portfolio/symbols";

/** One company's saved research output from a run. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; symbol: string }> }
) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!mayRun(request, "GET")) {
    return NextResponse.json(
      { error: "Research reports can only be seen on this computer." },
      { status: 403 }
    );
  }
  const { id, symbol: rawSymbol } = await params;
  const symbol = portfolioSymbol(rawSymbol);
  if (!isRunId(id) || !isSymbol(symbol) || !(await isOwnRun(id, space.owner))) {
    return NextResponse.json({ error: "Report not found." }, { status: 404 });
  }
  const result =
    (await readReport(id, symbol)) ??
    (livesOnDisk(await pickRuns.get(id, space.owner)) ? await readCompanyOutput(runsRoot(), id, symbol) : null);
  if (!result) {
    return NextResponse.json({ error: "Report not found." }, { status: 404 });
  }
  return NextResponse.json(result);
}
