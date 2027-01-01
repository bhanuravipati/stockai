"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { CircleAlertIcon, CircleCheckIcon, LoaderCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/accounts/actions";
import { CopyLink } from "./copy-link";

export interface Field {
  name: string;
  label: string;
  type?: "text" | "email" | "password" | "textarea" | "number";
  autoComplete?: string;
  value?: string;
  /** Shown but not changeable. */
  fixed?: boolean;
  optional?: boolean;
  hint?: string;
}

const box =
  "w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 read-only:bg-muted read-only:text-muted-foreground md:text-sm dark:bg-input/30 dark:read-only:bg-muted/40";

/** One form for every account page. `submit` returns what to do next; what was typed stays when there is a problem. */
export function AccountForm({
  fields,
  button,
  submit,
  done,
  saved,
  inline = false,
}: {
  fields: Field[];
  button: string;
  submit: (form: FormData) => Promise<Result>;
  /** Shown in place of the form once it worked. */
  done?: ReactNode;
  /** Said under the form once it worked; the form stays. */
  saved?: string;
  inline?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setResult(null);
    try {
      const next = await submit(new FormData(form));
      if (next.go) return window.location.assign(next.go); // a full load, so that the header knows who is here
      setResult(next);
      if (next.invite) form.reset();
    } catch {
      setResult({ error: "Could not reach the site. Check your connection and try again." });
    }
    setBusy(false);
  }

  if (done && result && !result.error) {
    return (
      <div role="status" className="flex items-start gap-2.5 rounded-lg border bg-muted/50 p-3">
        <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-gain-text" />
        {done}
      </div>
    );
  }

  return (
    // "post", so that a password never lands in the address if this is sent before the page is ready
    <form method="post" onSubmit={onSubmit}>
      <div className={inline ? "flex flex-col gap-3 sm:flex-row sm:items-end" : "flex flex-col gap-4"}>
        {fields.map((f) => {
          const shared = {
            id: `field-${f.name}`,
            name: f.name,
            required: !f.optional,
            defaultValue: f.value,
            readOnly: f.fixed,
            autoComplete: f.autoComplete,
            "aria-describedby": f.hint ? `hint-${f.name}` : undefined,
          };
          return (
            <div key={f.name} className="flex flex-1 flex-col gap-1.5">
              <label htmlFor={shared.id} className="text-sm font-medium">
                {f.label}
              </label>
              {f.type === "textarea" ? (
                <textarea {...shared} rows={3} maxLength={1000} className={`${box} py-2`} />
              ) : (
                <input {...shared} type={f.type ?? "text"} min={f.type === "number" ? 0 : undefined} minLength={f.autoComplete === "new-password" ? 8 : undefined} className={`${box} h-10`} />
              )}
              {f.hint && (
                <p id={`hint-${f.name}`} className="text-xs text-muted-foreground">
                  {f.hint}
                </p>
              )}
            </div>
          );
        })}
        <Button type="submit" disabled={busy} className="h-10 gap-2 px-4">
          {busy && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
          {busy ? "Please wait…" : button}
        </Button>
      </div>
      <div aria-live="polite">
        {result?.error && (
          <p className="mt-4 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm">
            <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
            <span className="min-w-0 wrap-anywhere">{result.error}</span>
          </p>
        )}
        {saved && result && !result.error && <p className="mt-3 text-sm text-muted-foreground">{saved}</p>}
        {result?.invite && <CopyLink path={result.invite} />}
      </div>
    </form>
  );
}
