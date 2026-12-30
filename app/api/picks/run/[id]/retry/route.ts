import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { isRunId } from "@/lib/picks/disk";
import { mayResearch, pickRuns } from "@/lib/picks/run-deps";
import { RESEARCH_OFF, startedResponse } from "@/lib/picks/run-response";

/** Starts a new run of only the companies that failed. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!mayResearch(request, "POST")) return NextResponse.json({ error: RESEARCH_OFF }, { status: 403 });
  const { id } = await params;
  if (!isRunId(id)) return NextResponse.json({ error: "This run is not known." }, { status: 404 });
  return startedResponse(() => pickRuns.retry(id, space));
}
