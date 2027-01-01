import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { readPage } from "@/lib/picks/ask-files";
import { runsRoot } from "@/lib/picks/disk";
import { isOwnRun, mayRun } from "@/lib/picks/run-deps";
import { portfolioSymbol } from "@/lib/portfolio/symbols";

/** The saved text of one page of a company's documents. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; symbol: string; page: string }> }) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!mayRun(request, "GET")) return NextResponse.json({ error: "Documents can only be read on this computer." }, { status: 403 });
  const { id, symbol, page } = await params;
  if (!(await isOwnRun(id, space.owner))) return NextResponse.json({ error: "This run is not known." }, { status: 404 });
  const found = await readPage(runsRoot(), id, portfolioSymbol(symbol), page);
  return found ? NextResponse.json(found) : NextResponse.json({ error: "Page not found." }, { status: 404 });
}
