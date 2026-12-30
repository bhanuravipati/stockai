import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GoogleButton, SignInForm } from "@/components/accounts/auth-forms";
import { CardPage } from "@/components/accounts/shell";
import { safeNext } from "@/lib/accounts/access";
import { googleReady } from "@/lib/accounts/auth-config";
import { homeOf } from "@/lib/accounts/roles";
import { getViewer } from "@/lib/accounts/viewer";

export const metadata: Metadata = { title: "Sign in — Nebulion" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = safeNext((await searchParams).next);
  const viewer = await getViewer();
  if (viewer) redirect(next ?? homeOf(viewer));
  const onward = `/sign-up${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  // Without an address to return to, this page itself sends each person to the right place.
  const after = next ?? "/sign-in";
  return (
    <CardPage
      title="Welcome back"
      about="Sign in to see your reports, portfolio and saved screens."
      foot={
        <>
          <p>
            New here? <Link href={onward}>Create an account</Link>
          </p>
          <p>
            <Link href="/forgot-password">Forgot your password?</Link>
          </p>
        </>
      }
    >
      {googleReady() && <GoogleButton next={after} />}
      <SignInForm next={after} />
    </CardPage>
  );
}
