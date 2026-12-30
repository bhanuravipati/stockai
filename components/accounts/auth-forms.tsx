"use client";

import { CircleAlertIcon } from "lucide-react";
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

/** Google's own mark, in its own colours. */
const GoogleLogo = () => (
  <svg aria-hidden viewBox="0 0 48 48" className="size-4.5">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

/** `from` is this page: Google comes back to it when it did not work, with the reason in the address. */
export function GoogleButton({ next, from }: { next: string; from: string }) {
  return (
    <>
      <Button variant="outline" className="h-10 w-full gap-2.5" onClick={() => authClient.signIn.social({ provider: "google", callbackURL: next, errorCallbackURL: from })}>
        <GoogleLogo />
        Continue with Google
      </Button>
      <p className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
        or with your email
      </p>
    </>
  );
}

export const Problem = ({ children }: { children: string }) => (
  <p role="alert" className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm">
    <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
    {children}
  </p>
);

/** For someone already signed in with a password. */
export const ConnectGoogle = () => (
  <Button variant="outline" className="h-10 gap-2.5" onClick={() => authClient.linkSocial({ provider: "google", callbackURL: "/account", errorCallbackURL: "/account" })}>
    <GoogleLogo />
    Connect Google
  </Button>
);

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
