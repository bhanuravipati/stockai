import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GoogleButton, SignUpForm } from "@/components/accounts/auth-forms";
import { CardPage } from "@/components/accounts/shell";
import { safeNext } from "@/lib/accounts/access";
import { googleReady } from "@/lib/accounts/auth-config";
import { homeOf } from "@/lib/accounts/roles";
import { getViewer } from "@/lib/accounts/viewer";

export const metadata: Metadata = { title: "Create an account — Nebulion" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = safeNext((await searchParams).next);
  const viewer = await getViewer();
  if (viewer) redirect(next ?? homeOf(viewer));
  return (
    <CardPage
      title="Create your account"
      about="For anyone who wants to research NSE and BSE companies."
      foot={
        <>
          <p>
            Already have an account? <Link href={`/sign-in${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Sign in</Link>
          </p>
          <p>
            For a company? <Link href="/request-access">Request access</Link>
          </p>
        </>
      }
    >
      {googleReady() && <GoogleButton next={next ?? "/"} />}
      <SignUpForm next={next ?? "/"} />
    </CardPage>
  );
}
