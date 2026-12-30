import { NextRequest, NextResponse } from "next/server";
import { homeOf, roleName, spaceName } from "@/lib/accounts/roles";
import { viewerFrom } from "@/lib/accounts/viewer";

/** Who is signed in, for the menu in the header. */
export async function GET(request: NextRequest) {
  const viewer = await viewerFrom(request.headers);
  const me = viewer && {
    name: viewer.name,
    email: viewer.email,
    role: roleName(viewer),
    organization: viewer.member?.organizationName ?? null,
    space: spaceName(viewer),
    home: homeOf(viewer),
  };
  return NextResponse.json({ me }, { headers: { "Cache-Control": "no-store" } });
}
