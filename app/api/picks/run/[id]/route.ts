import { NextRequest, NextResponse } from "next/server";
import { isRunId, readRunFromDisk, runsRoot } from "@/lib/picks/disk";
import { mayRun, pickRuns } from "@/lib/picks/run-deps";

/** How one run is going: in memory first, then from saved run files on disk. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!mayRun(request, "GET")) return NextResponse.json({ error: "Research runs can only be seen on this computer." }, { status: 403 });
  const { id } = await params;
  if (!isRunId(id)) return NextResponse.json({ error: "This run is not known." }, { status: 404 });
  const run = (await pickRuns.get(id)) ?? (await readRunFromDisk(runsRoot(), id));
  if (!run) return NextResponse.json({ error: "This run is no longer known. The server may have restarted." }, { status: 404 });
  return NextResponse.json(run);
}
