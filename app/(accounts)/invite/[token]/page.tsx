import type { Metadata } from "next";
import Link from "next/link";
import { GoogleButton, JoinButton, JoinNewForm, SignOutButton } from "@/components/accounts/auth-forms";
import { CardPage } from "@/components/accounts/shell";
import { buttonVariants } from "@/components/ui/button";
import { googleReady } from "@/lib/accounts/auth-config";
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
        <p className="text-sm wrap-anywhere">You are signed in as {viewer.email}. Sign out to join with the invited email.</p>
        <div className="grid [&>button]:h-10">
          <SignOutButton next={`/invite/${token}`} />
        </div>
      </CardPage>
    );
  }
  return (
    <CardPage title={title} about={about}>
      {viewer ? (
        <JoinButton token={token} />
      ) : hasAccount ? (
        <>
          <p className="text-sm">This email already has an account.</p>
          <Link href={`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`} className={buttonVariants({ className: "h-10" })}>
            Sign in to join
          </Link>
        </>
      ) : (
        <>
          {googleReady() && <GoogleButton next={`/invite/${token}`} from={`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`} />}
          <JoinNewForm token={token} email={email} />
        </>
      )}
    </CardPage>
  );
}
