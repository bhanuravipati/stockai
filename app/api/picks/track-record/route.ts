import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { mayRun } from "@/lib/picks/run-deps";
import { readTrackRecord } from "@/lib/picks/track-store";

/** How every saved report turned out beside the Nifty. */
export async function GET(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!mayRun(request, "GET")) return NextResponse.json({ error: "The track record can only be seen on this computer." }, { status: 403 });
  try {
    return NextResponse.json(await readTrackRecord(space.owner));
  } catch (error) {
    console.error("[picks] could not read the track record:", error);
    return NextResponse.json({ error: "The track record could not be read. Check that the database is running, then try again." }, { status: 502 });
  }
}
