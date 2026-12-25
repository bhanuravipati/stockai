"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { JudgeOptions } from "@/lib/picks/score-types";
import { readState, settingsQuery } from "@/lib/picks/url";
import { HOLD_OPTIONS, RISK_OPTIONS } from "./labels";

/** Holding time and risk from the link. Changing one makes no request: scores are worked out in the page. */
export function useRunSettings(): [JudgeOptions, (next: Partial<JudgeOptions>) => void] {
  const pathname = usePathname();
  const { hold, risk } = readState(new URLSearchParams(useSearchParams().toString()));
  // Not router.replace, which asks the server for the page again.
  const change = (next: Partial<JudgeOptions>) =>
    window.history.replaceState(null, "", pathname + settingsQuery({ hold, risk, ...next }) + window.location.hash);
  return [{ hold, risk }, change];
}

const SELECT =
  "h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function RunSettings({ value, onChange }: { value: JudgeOptions; onChange: (next: Partial<JudgeOptions>) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:w-80">
      <label className="space-y-1 text-xs text-muted-foreground">
        <span className="block">You would hold for</span>
        <select value={value.hold} onChange={(e) => onChange({ hold: e.target.value as JudgeOptions["hold"] })} className={`${SELECT} text-foreground`}>
          {HOLD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">
        <span className="block">Risk you accept</span>
        <select value={value.risk} onChange={(e) => onChange({ risk: e.target.value as JudgeOptions["risk"] })} className={`${SELECT} text-foreground`}>
          {RISK_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
    </div>
  );
}
