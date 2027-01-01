import { NextResponse, type NextRequest } from "next/server";
import { needs } from "@/lib/accounts/access";
import { SIGN_IN_FIRST, viewerFrom } from "@/lib/accounts/viewer";

/** The gate. Which address needs what is in `lib/accounts/access.ts`. */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const need = needs(pathname);
  if (need === "nothing") return NextResponse.next();

  const isApi = pathname.startsWith("/api/");
  const secret = process.env.ADMIN_SEED_SECRET;
  if (need === "super" && isApi && secret && request.headers.get("x-admin-secret") === secret) return NextResponse.next();

  const viewer = await viewerFrom(request.headers);
  if (!viewer) {
    if (isApi) return NextResponse.json({ error: SIGN_IN_FIRST }, { status: 401 });
    return NextResponse.redirect(new URL(`/sign-in?next=${encodeURIComponent(pathname + search)}`, request.url));
  }
  if (need === "super" && !viewer.superAdmin) {
    if (isApi) return NextResponse.json({ error: "Only the super admin can do this." }, { status: 403 });
    return NextResponse.redirect(new URL("/", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // The two upload routes check for themselves: a body that passes here is cut at 10 MB.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/picks/documents/upload$|api/companies/[^/]+/research/documents$).*)"],
};
