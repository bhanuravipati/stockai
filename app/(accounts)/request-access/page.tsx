import type { Metadata } from "next";
import Link from "next/link";
import { RequestAccessForm } from "@/components/accounts/auth-forms";
import { CardPage } from "@/components/accounts/shell";

export const metadata: Metadata = { title: "Access for companies — Nebulion" };

export default function RequestAccessPage() {
  return (
    <CardPage
      title="Access for your company"
      about="Your team works together in one private space. We set it up and invite your admin, who invites everyone else."
      foot={
        <p>
          Only for yourself? <Link href="/sign-up">Create an account</Link>
        </p>
      }
    >
      <RequestAccessForm />
    </CardPage>
  );
}
