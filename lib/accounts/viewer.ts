import { parseCookies } from "better-auth/cookies";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { auth } from "./auth";
import type { Viewer } from "./roles";
import { spaceOf, type Space } from "./space";
import { PERSONAL_COOKIE } from "./space-cookie";
import { viewerOf } from "./store";

/** The signed-in person, read from the database each time, so a pause or removal counts at once. */
export async function viewerFrom(requestHeaders: Headers): Promise<Viewer | null> {
  const session = await auth.api.getSession({ headers: requestHeaders });
  const viewer = session && (await viewerOf(prisma, session.user.id));
  return viewer && { ...viewer, personal: !!viewer.member && parseCookies(requestHeaders.get("cookie") ?? "").get(PERSONAL_COOKIE) === "1" };
}

export const getViewer = cache(async () => viewerFrom(await headers()));

export async function requireViewer(next: string): Promise<Viewer> {
  return (await getViewer()) ?? redirect(`/sign-in?next=${encodeURIComponent(next)}`);
}

export async function requireSuper(): Promise<Viewer> {
  const viewer = await requireViewer("/admin");
  return viewer.superAdmin ? viewer : redirect("/");
}

/** The admin of an organization, for its team pages. */
export async function requireAdmin() {
  const viewer = await requireViewer("/team");
  const { member } = viewer;
  return member?.role === "admin" ? { ...viewer, member } : redirect("/account");
}

export const SIGN_IN_FIRST = "Sign in to use this.";

/** The space a request works in, for every route that touches reports or documents. Null when nobody is signed in: answer `signInFirst()`. */
export async function spaceFrom(request: Request): Promise<Space | null> {
  const viewer = await viewerFrom(request.headers);
  return viewer && spaceOf(viewer);
}

export const signInFirst = () => Response.json({ error: SIGN_IN_FIRST }, { status: 401 });
