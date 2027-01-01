import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { askable, readPages } from "@/lib/picks/ask-files";
import { MAX_QUESTION } from "@/lib/picks/ask-types";
import { runsRoot } from "@/lib/picks/disk";
import { findWords, wordsPattern, type WordResult } from "@/lib/picks/find-words";
import { isOwnRun, mayRun } from "@/lib/picks/run-deps";

/** Every place the exact words stand in a run's documents. Free: no AI. `symbol` keeps to one company. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!mayRun(request, "GET")) return NextResponse.json({ error: "Documents can only be searched on this computer." }, { status: 403 });
  const { id } = await params;
  if (!(await isOwnRun(id, space.owner))) return NextResponse.json({ error: "This run is not known." }, { status: 404 });
  const words = request.nextUrl.searchParams.get("words") ?? "";
  const symbol = request.nextUrl.searchParams.get("symbol");
  if (words.length > MAX_QUESTION || !wordsPattern(words)) return NextResponse.json({ error: "Type a word or a number to look for." }, { status: 400 });
  const companies = (await askable(runsRoot(), id)).filter((c) => !symbol || c.symbol === symbol);
  if (!companies.length) return NextResponse.json({ error: "This run has no saved documents for that." }, { status: 404 });
  const results: WordResult[] = await Promise.all(
    companies.map(async (c) => ({ symbol: c.symbol, name: c.name, ...findWords(await readPages(runsRoot(), id, c.symbol), words) }))
  );
  return NextResponse.json(results);
}
