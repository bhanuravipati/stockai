import { NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { readFlows } from "@/lib/screener-universe";

/** Where every ₹100 each screened company earned went, year by year (lib/money-flow.ts). */
export async function GET(request: Request) {
  if (!(await spaceFrom(request))) return signInFirst();
  try {
    return NextResponse.json(await readFlows());
  } catch (error) {
    console.error("[/api/companies/screen/flows] failed:", error);
    return NextResponse.json({ error: "Where the money went is temporarily unavailable. Try again shortly." }, { status: 502 });
  }
}
