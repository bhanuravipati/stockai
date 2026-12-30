import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { isRunId, readRunFromDisk, runsRoot } from "@/lib/picks/disk";
import { isOwnRun, mayRun, pickRuns } from "@/lib/picks/run-deps";
import { readCards } from "@/lib/picks/run-store";

/** How one run is going: in memory first, then from saved run files on disk. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!mayRun(request, "GET")) return NextResponse.json({ error: "Research runs can only be seen on this computer." }, { status: 403 });
  const { id } = await params;
  if (!isRunId(id) || !(await isOwnRun(id, space.owner))) return NextResponse.json({ error: "This run is not known." }, { status: 404 });
  const run = (await pickRuns.get(id, space.owner)) ?? (await readRunFromDisk(runsRoot(), id));
  if (!run) return NextResponse.json({ error: "This run is no longer known. The server may have restarted." }, { status: 404 });
  if (run.sample || !run.companies.some((c) => c.state === "done")) return NextResponse.json({ ...run, cards: [] });
  // Null says the results are there but could not be read, which is not the same as having none.
  const cards = await readCards(run).catch((error) => {
    console.error(`[picks] could not read the results of run ${id}:`, error);
    return null;
  });
  return NextResponse.json({ ...run, cards });
}
