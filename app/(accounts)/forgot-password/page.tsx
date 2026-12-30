import type { Metadata } from "next";
import Link from "next/link";
import { ForgotPasswordForm } from "@/components/accounts/auth-forms";
import { CardPage } from "@/components/accounts/shell";
import { mailReady } from "@/lib/accounts/mail";

export const metadata: Metadata = { title: "Forgot password — Nebulion" };

export default function ForgotPasswordPage() {
  return (
    <CardPage title="Forgot your password?" foot={<Link href="/sign-in">Back to sign in</Link>}>
      {mailReady() ? <ForgotPasswordForm /> : <p className="text-sm">We cannot send emails yet, so a password cannot be changed here.</p>}
    </CardPage>
  );
}
