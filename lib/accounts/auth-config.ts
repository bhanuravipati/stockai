import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import type { PrismaClient } from "@/lib/generated/prisma/client";
import { mailReady, sendLink } from "./mail";

export const googleReady = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

/** Identity only: passwords, sessions and Google. Organizations and roles are ours, in `store.ts`. */
export function createAuth(prisma: PrismaClient) {
  return betterAuth({
    appName: "Nebulion",
    database: prismaAdapter(prisma, { provider: "postgresql", transaction: true }),
    user: { additionalFields: { superAdmin: { type: "boolean", required: false, defaultValue: false, input: false } } },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: mailReady() ? ({ user, url }) => sendLink(user.email, "choose a new password", url) : undefined,
    },
    emailVerification: mailReady()
      ? { sendOnSignUp: true, sendVerificationEmail: ({ user, url }) => sendLink(user.email, "confirm your email", url) }
      : undefined,
    socialProviders: googleReady()
      ? { google: { clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET!, prompt: "select_account" } }
      : undefined,
    databaseHooks: {
      session: {
        create: {
          before: async ({ userId }) => {
            const user = await prisma.user.findUnique({ where: { id: userId }, select: { pausedAt: true } });
            if (user?.pausedAt) throw new APIError("FORBIDDEN", { message: "This account is paused. Contact us if you think this is a mistake." });
          },
        },
      },
    },
    // Google may join an existing account only when that email was confirmed here (the default). Otherwise whoever
    // first signed up with someone else's email would share their account.
    account: { accountLinking: { requireLocalEmailVerified: true } },
    onAPIError: { errorURL: "/sign-in" },
    // In the database, so that a restart or a second server does not give more tries.
    rateLimit: { enabled: true, storage: "database" },
    plugins: [nextCookies()], // must stay last
  });
}
