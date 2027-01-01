import { NextRequest, NextResponse } from "next/server";
import { readRecord } from "@/lib/daily-record-store";

/** What this company's figures were on every day we kept them. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  try {
    return NextResponse.json(await readRecord(symbol.toUpperCase()));
  } catch (error) {
    console.error("[/api/record] Error:", error);
    return NextResponse.json({ error: "The daily record could not be read just now." }, { status: 500 });
  }
}
