import type { Metadata } from "next";
import Link from "next/link";
import { JoinButton, JoinNewForm, SignOutButton } from "@/components/accounts/auth-forms";
import { CardPage } from "@/components/accounts/shell";
import { ROLE_LABEL } from "@/lib/accounts/roles";
import { findInvitation } from "@/lib/accounts/store";
import { getViewer } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Invitation — Nebulion", referrer: "no-referrer", robots: { index: false } };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [invitation, viewer] = await Promise.all([findInvitation(prisma, token), getViewer()]);
  if (!invitation) {
    return <CardPage title="This invitation is no longer valid" about="It may have been used, replaced or be over 7 days old. Ask the person who sent it for a new one." />;
  }
  const { email, organizationName, role, hasAccount } = invitation;
  const title = `Join ${organizationName}`;
  const about = `You are invited as ${ROLE_LABEL[role].toLowerCase()}, with ${email}.`;
  if (viewer && viewer.email !== email) {
    return (
      <CardPage title={title} about={about}>
        <p className="text-sm">You are signed in as {viewer.email}. Sign out to join with the invited email.</p>
        <SignOutButton next={`/invite/${token}`} />
      </CardPage>
    );
  }
  return (
    <CardPage title={title} about={about}>
      {viewer ? (
        <JoinButton token={token} />
      ) : hasAccount ? (
        <p className="text-sm [&_a]:underline [&_a]:underline-offset-4">
          This email already has an account. <Link href={`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`}>Sign in to join</Link>
        </p>
      ) : (
        <JoinNewForm token={token} email={email} />
      )}
    </CardPage>
  );
}
