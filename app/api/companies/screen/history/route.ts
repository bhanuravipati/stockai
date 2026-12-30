import { NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { readHistory } from "@/lib/screener-universe";

/** Every screened company's last years, for the 3D market's time machine. */
export async function GET(request: Request) {
  if (!(await spaceFrom(request))) return signInFirst();
  try {
    return NextResponse.json(await readHistory());
  } catch (error) {
    console.error("[/api/companies/screen/history] failed:", error);
    return NextResponse.json({ error: "The past years are temporarily unavailable. Try again shortly." }, { status: 502 });
  }
}
