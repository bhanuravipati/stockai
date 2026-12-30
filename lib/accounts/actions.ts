"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { refresh } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { auth } from "./auth";
import * as dashboard from "./dashboard";
import { homeOf } from "./roles";
import * as store from "./store";
import { getViewer } from "./viewer";

/** `invite` is the path of a new invitation, shown once. `go` is where to go next. */
export type Result = { error?: string; invite?: string; go?: string };

const email = z.email("Enter a valid email address.").max(200);
const text = (what: string, max = 100) => z.string().trim().min(1, `Enter ${what}.`).max(max, `Keep ${what} under ${max} characters.`);
const id = z.string().min(1).max(100);

async function answer(work: () => Promise<Result | void>): Promise<Result> {
  try {
    return (await work()) ?? {};
  } catch (error) {
    if (error instanceof z.ZodError) return { error: error.issues[0].message };
    if (error instanceof store.Refused || isAPIError(error)) return { error: error.message };
    console.error("[accounts]", error);
    return { error: "Something went wrong. Please try again." };
  }
}

const inviteLink = (token: string): Result => ({ invite: `/invite/${token}` });

export const createOrganization = async (form: FormData) =>
  answer(async () => {
    const asked = z.object({ name: text("the organization's name"), email }).parse(Object.fromEntries(form));
    const { token } = await store.createOrganization(prisma, await getViewer(), asked.name, asked.email);
    refresh();
    return inviteLink(token);
  });

export const invitePerson = async (organizationId: string, form: FormData) =>
  answer(async () => {
    const token = await store.invite(prisma, await getViewer(), id.parse(organizationId), email.parse(form.get("email")));
    refresh();
    return inviteLink(token);
  });

export const setPaused = async (organizationId: string, paused: boolean) =>
  answer(async () => {
    await store.setPaused(prisma, await getViewer(), id.parse(organizationId), z.boolean().parse(paused));
    refresh();
  });

export const removeMember = async (memberId: string) =>
  answer(async () => {
    await store.removeMember(prisma, await getViewer(), id.parse(memberId));
    refresh();
  });

export const cancelInvitation = async (invitationId: string) =>
  answer(async () => {
    await store.cancelInvitation(prisma, await getViewer(), id.parse(invitationId));
    refresh();
  });

export const closeRequest = async (requestId: string) =>
  answer(async () => {
    await store.closeRequest(prisma, await getViewer(), id.parse(requestId));
    refresh();
  });

/** Nothing is refreshed: the request would leave the page and take the link, which is shown once, with it. */
export const acceptRequest = async (requestId: string) => answer(async () => inviteLink(await store.acceptRequest(prisma, await getViewer(), id.parse(requestId))));

const limit = z.coerce.number({ error: "Enter a number." }).int("Enter a whole number.").min(0, "Enter 0 or more.").max(100_000, "Enter 100,000 or less.");
/** An empty box is not 0. */
const filled = (value: unknown) => (typeof value === "string" && value.trim() ? value : undefined);

export const setLimits = async (form: FormData) =>
  answer(async () => {
    const field = (name: string) => limit.parse(filled(form.get(name)));
    await dashboard.setLimits(prisma, await getViewer(), { organization: field("organization"), person: field("person"), total: field("total") });
    refresh();
  });

/** Left empty, the organization goes back to the standard limit. */
export const setOrganizationLimit = async (organizationId: string, form: FormData) =>
  answer(async () => {
    const asked = filled(form.get("limit"));
    await dashboard.setOrganizationLimit(prisma, await getViewer(), id.parse(organizationId), asked === undefined ? null : limit.parse(asked));
    refresh();
  });

export const setPersonPaused = async (personId: string, paused: boolean) =>
  answer(async () => {
    await dashboard.setPersonPaused(prisma, await getViewer(), id.parse(personId), z.boolean().parse(paused));
    refresh();
  });

export const deleteReport = async (kind: dashboard.ReportKind, reportId: string) =>
  answer(async () => {
    await dashboard.deleteReport(prisma, await getViewer(), z.enum(["sentiment", "research", "portfolio", "picks"]).parse(kind), id.parse(reportId));
    refresh();
  });

export const requestAccess = async (form: FormData) =>
  answer(async () => {
    const asked = z
      .object({ name: text("your name"), company: text("your company"), email, message: z.string().trim().max(1000, "Keep the message under 1000 characters.") })
      .parse(Object.fromEntries(form));
    await store.requestAccess(prisma, asked);
  });

/** Joins with the account that is signed in. */
export const joinOrganization = async (token: string) =>
  answer(async () => {
    const viewer = await getViewer();
    await store.acceptInvitation(prisma, viewer, id.parse(token));
    return { go: homeOf((await store.viewerOf(prisma, viewer!.id))!) };
  });

/** Makes the account for the invited email, signs it in and joins. */
export const joinWithNewAccount = async (token: string, form: FormData) =>
  answer(async () => {
    const asked = z.object({ name: text("your name"), password: z.string().min(8, "Use at least 8 characters.").max(128) }).parse(Object.fromEntries(form));
    const invitation = await store.findInvitation(prisma, id.parse(token));
    if (!invitation) throw new store.Refused("This invitation is no longer valid. Ask for a new one.");
    if (invitation.hasAccount) throw new store.Refused("This email already has an account. Sign in to join.");
    const { user } = await auth.api.signUpEmail({ body: { ...asked, email: invitation.email }, headers: await headers() });
    await store.acceptInvitation(prisma, await store.viewerOf(prisma, user.id), token);
    return { go: homeOf((await store.viewerOf(prisma, user.id))!) };
  });
