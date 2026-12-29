import { NextRequest, NextResponse } from "next/server";
import { readPage } from "@/lib/picks/ask-files";
import { runsRoot } from "@/lib/picks/disk";
import { mayRun } from "@/lib/picks/run-deps";
import { portfolioSymbol } from "@/lib/portfolio/symbols";

/** The saved text of one page of a company's documents. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; symbol: string; page: string }> }) {
  if (!mayRun(request, "GET")) return NextResponse.json({ error: "Documents can only be read on this computer." }, { status: 403 });
  const { id, symbol, page } = await params;
  const found = await readPage(runsRoot(), id, portfolioSymbol(symbol), page);
  return found ? NextResponse.json(found) : NextResponse.json({ error: "Page not found." }, { status: 404 });
}
