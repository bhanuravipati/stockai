import { NextResponse } from "next/server";
import { limitReached } from "@/lib/accounts/usage";

export const RESEARCH_OFF = "Real research is switched off. Set PICKS_RUN_ENABLED=true in .env and restart the app.";

/** 429 when the month's limit is reached, 202 with the run id, 409 when another run is going, 404 when there is nothing to carry on. */
export async function startedResponse(begin: () => Promise<{ id: string } | { busy: string } | null>) {
  try {
    const started = await begin();
    if (!started) return NextResponse.json({ error: "There is nothing left to do in this run." }, { status: 404 });
    if ("busy" in started) return NextResponse.json({ error: "A run is already going.", runId: started.busy || undefined }, { status: 409 });
    return NextResponse.json({ runId: started.id }, { status: 202 });
  } catch (error) {
    const full = limitReached(error);
    if (full) return full;
    console.error("[picks] a run could not start:", error);
    return NextResponse.json({ error: "The run could not be saved, so nothing was started. Is the database running?" }, { status: 502 });
  }
}
