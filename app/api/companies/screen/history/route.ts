import { NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { readHistory } from "@/lib/screener-universe";

/** Every screened company's last years, for the 3D market's time machine and book value; `of=TCS,INFY` asks for a few. */
export async function GET(request: Request) {
  if (!(await spaceFrom(request))) return signInFirst();
  try {
    const all = await readHistory();
    const of = new URL(request.url).searchParams.get("of");
    return NextResponse.json(of === null ? all : Object.fromEntries(of.split(",").slice(0, 10).flatMap((s) => (Object.hasOwn(all, s) ? [[s, all[s]]] : []))));
  } catch (error) {
    console.error("[/api/companies/screen/history] failed:", error);
    return NextResponse.json({ error: "The past years are temporarily unavailable. Try again shortly." }, { status: 502 });
  }
}
