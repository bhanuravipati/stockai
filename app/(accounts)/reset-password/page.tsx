import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/accounts/auth-forms";
import { CardPage } from "@/components/accounts/shell";

export const metadata: Metadata = { title: "New password — Nebulion", referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return typeof token === "string" ? (
    <CardPage title="Choose a new password" about="You will be signed out everywhere else.">
      <ResetPasswordForm token={token} />
    </CardPage>
  ) : (
    <CardPage title="This link no longer works" foot={<Link href="/forgot-password">Ask for a new link</Link>} />
  );
}
