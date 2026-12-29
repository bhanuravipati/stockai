import { NextRequest, NextResponse } from "next/server";
import { mayResearch } from "@/lib/picks/run-deps";
import { usualInputTokens } from "@/lib/picks/run-store";

/** Whether real, paid research is switched on, and about how much one company uses. */
export async function GET(request: NextRequest) {
  return NextResponse.json({ research: mayResearch(request, "GET"), inputTokensPerCompany: await usualInputTokens().catch(() => null) });
}
