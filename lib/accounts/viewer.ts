import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { auth } from "./auth";
import type { Viewer } from "./roles";
import { viewerOf } from "./store";

/** The signed-in person, read from the database each time, so a pause or removal counts at once. */
export async function viewerFrom(requestHeaders: Headers): Promise<Viewer | null> {
  const session = await auth.api.getSession({ headers: requestHeaders });
  return session && viewerOf(prisma, session.user.id);
}

export const getViewer = cache(async () => viewerFrom(await headers()));

export async function requireViewer(next: string): Promise<Viewer> {
  return (await getViewer()) ?? redirect(`/sign-in?next=${encodeURIComponent(next)}`);
}

export const SIGN_IN_FIRST = "Sign in to use this.";

/** For the routes the proxy leaves out: the answer to give, or null when the person may go on. */
export async function refuse(request: Request): Promise<Response | null> {
  return (await viewerFrom(request.headers)) ? null : Response.json({ error: SIGN_IN_FIRST }, { status: 401 });
}
