import { NextRequest, NextResponse } from "next/server";
import { refreshIfDue } from "@/lib/screener-universe";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/** The daily job when hosted (vercel.json). Vercel sends CRON_SECRET; without that setting the job stays off. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ result: await refreshIfDue() });
}
