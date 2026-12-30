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
    <div className="mt-4 flex flex-col gap-3 rounded-lg border bg-muted/50 p-3">
      <p className="text-sm">Send this link to them yourself. It works once, for 7 days, and is not shown again.</p>
      <div className="flex items-center gap-2">
        <input readOnly value={link} aria-label="Invitation link" onFocus={(e) => e.target.select()} className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50" />
        <Button type="button" variant="outline" className="h-9 min-w-24" onClick={copy}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}
