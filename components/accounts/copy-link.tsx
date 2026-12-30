"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

/** An invitation link, shown once. It only appears after a click, so `window` is there. */
export function CopyLink({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  const link = window.location.origin + path;
  const copy = () => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false));
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3">
      <p className="text-sm">Send this link to them yourself. It works once, for 7 days, and is not shown again.</p>
      <div className="flex items-center gap-2">
        <input readOnly value={link} aria-label="Invitation link" onFocus={(e) => e.target.select()} className="h-8 min-w-0 flex-1 rounded-lg border bg-background px-2 font-mono text-xs" />
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}
