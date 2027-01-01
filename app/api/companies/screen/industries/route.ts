import { NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { familyFigures } from "@/lib/screener/family-figures";
import { readUniverse } from "@/lib/screener-universe";

/** The industry filter: how many companies each family holds, and its middle company on the figures that matter there. */
export async function GET(request: Request) {
  if (!(await spaceFrom(request))) return signInFirst();
  try {
    const { rows } = await readUniverse();
    return NextResponse.json(familyFigures(rows));
  } catch (error) {
    console.error("[/api/companies/screen/industries] failed:", error);
    return NextResponse.json({ error: "The industries are temporarily unavailable. Try again shortly." }, { status: 502 });
  }
}
