"use client";

import { Button } from "@/components/ui/button";
import { joinOrganization, joinWithNewAccount, requestAccess, type Result } from "@/lib/accounts/actions";
import { authClient } from "@/lib/accounts/auth-client";
import { AccountForm } from "./account-form";

type Answer = { error: { message?: string; status: number } | null };

function told({ error }: Answer, go?: string): Result {
  if (!error) return { go };
  if (error.status === 429) return { error: "Too many tries. Wait a few seconds and try again." };
  return { error: error.message || "Something went wrong. Please try again." };
}
const field = (form: FormData, name: string) => String(form.get(name) ?? "");

const EMAIL = { name: "email", label: "Email", type: "email", autoComplete: "email" } as const;
const NEW_PASSWORD = { name: "password", label: "Password", type: "password", autoComplete: "new-password", hint: "At least 8 characters." } as const;
const NAME = { name: "name", label: "Name", autoComplete: "name" } as const;

export function GoogleButton({ next }: { next: string }) {
  return (
    <>
      <Button variant="outline" className="h-10 w-full" onClick={() => authClient.signIn.social({ provider: "google", callbackURL: next })}>
        Continue with Google
      </Button>
      <p className="text-center text-xs text-muted-foreground">or with your email</p>
    </>
  );
}

export function SignInForm({ next }: { next: string }) {
  return (
    <AccountForm
      button="Sign in"
      fields={[EMAIL, { name: "password", label: "Password", type: "password", autoComplete: "current-password" }]}
      submit={async (form) => told(await authClient.signIn.email({ email: field(form, "email"), password: field(form, "password") }), next)}
    />
  );
}

export function SignUpForm({ next }: { next: string }) {
  return (
    <AccountForm
      button="Create account"
      fields={[NAME, EMAIL, NEW_PASSWORD]}
      submit={async (form) =>
        told(await authClient.signUp.email({ name: field(form, "name"), email: field(form, "email"), password: field(form, "password"), callbackURL: next }), next)
      }
    />
  );
}

export function RequestAccessForm() {
  return (
    <AccountForm
      button="Send request"
      fields={[NAME, { name: "company", label: "Company", autoComplete: "organization" }, { ...EMAIL, label: "Work email" }, { name: "message", label: "What would you use it for? (optional)", type: "textarea", optional: true }]}
      submit={requestAccess}
      done={<p className="text-sm">Thank you. We have your request and will write to you.</p>}
    />
  );
}

export function ForgotPasswordForm() {
  return (
    <AccountForm
      button="Send me a link"
      fields={[EMAIL]}
      submit={async (form) => told(await authClient.requestPasswordReset({ email: field(form, "email"), redirectTo: "/reset-password" }))}
      done={<p className="text-sm">If this email has an account, a link to choose a new password is on its way.</p>}
    />
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  return (
    <AccountForm
      button="Save new password"
      fields={[{ ...NEW_PASSWORD, label: "New password" }]}
      submit={async (form) => told(await authClient.resetPassword({ token, newPassword: field(form, "password") }), "/sign-in")}
    />
  );
}

export function JoinNewForm({ token, email }: { token: string; email: string }) {
  return (
    <AccountForm
      button="Create account and join"
      fields={[{ ...EMAIL, name: "username", value: email, fixed: true, autoComplete: "username" }, { ...NAME, label: "Your name" }, NEW_PASSWORD]}
      submit={(form) => joinWithNewAccount(token, form)}
    />
  );
}

export const JoinButton = ({ token }: { token: string }) => <AccountForm button="Join" fields={[]} submit={() => joinOrganization(token)} />;

export function SignOutButton({ next = "/" }: { next?: string }) {
  return (
    <Button variant="outline" onClick={() => authClient.signOut().then(() => window.location.assign(next))}>
      Sign out
    </Button>
  );
}
