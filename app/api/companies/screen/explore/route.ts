import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { getPeerColumn, REPORT_COLUMNS } from "@/lib/peer-columns";
import { chooseCompanies } from "@/lib/screener/choose";
import { pack, type ExploreWire } from "@/lib/screener/explore";

// A refresh, when one was missed, goes on after the answer is sent.
export const maxDuration = 300;

const MOST_KEYS = 160;

/** Every company the screen looks at, with only the asked figures, so the charts follow a slider without asking again. */
export async function GET(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  try {
    const chosen = await chooseCompanies(request, space.owner);
    if (chosen instanceof NextResponse) return chosen;
    const { plan, universe, scores, pricesAsOf } = chosen;
    const asked = [...plan.metricKeys, ...(request.nextUrl.searchParams.get("keys") ?? "").split(",")];
    const reports = new Set<string>(REPORT_COLUMNS.map((c) => c.key));
    const keys = [...new Set(asked)].filter((k) => getPeerColumn(k) && (scores || !reports.has(k))).slice(0, MOST_KEYS);
    return NextResponse.json({
      ...pack(universe, keys),
      pricesAsOf: pricesAsOf?.toISOString() ?? null,
    } satisfies ExploreWire);
  } catch (error) {
    console.error("[/api/companies/screen/explore] failed:", error);
    return NextResponse.json({ error: "Screener data is temporarily unavailable. Try again shortly." }, { status: 502 });
  }
}
