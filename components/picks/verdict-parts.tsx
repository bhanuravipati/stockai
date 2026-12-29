"use client";

import { useState } from "react";
import type { Judgement, Verdict } from "@/lib/picks/score-types";
import { EVIDENCE_LABELS, VERDICT_STYLES } from "@/lib/picks/verdict-labels";
import { valuationShort, type ValuationLabel } from "@/lib/picks/valuation";
import type { Reliability } from "@/lib/picks/winners";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Shared by the winners list and the report, so both describe a score in the same words. */
export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  const { label, badgeClass } = VERDICT_STYLES[verdict];
  return <Badge variant="outline" className={cn("font-semibold", badgeClass)}>{label}</Badge>;
}

const VALUATION_TONES: Partial<Record<ValuationLabel, string>> = { underpriced: "text-gain", overpriced: "text-loss" };

/** "Underpriced 32%". Always a word, so the colour is never needed. */
export function ValuationTag({ label, gap }: { label: ValuationLabel; gap: number | null }) {
  return <span className={cn("text-xs font-medium whitespace-nowrap", VALUATION_TONES[label] ?? "text-muted-foreground")}>{valuationShort(label, gap)}</span>;
}

export function CloseCall({ judgement: { closeTo } }: { judgement: Judgement }) {
  if (!closeTo) return null;
  return (
    <p className="text-xs">
      <span className="font-semibold">Close call:</span>{" "}
      <span className="text-muted-foreground">a score up to 3 points different would make this “{VERDICT_STYLES[closeTo].label}”.</span>
    </p>
  );
}

const DAY_MS = 86_400_000;
function age(iso: string, now: number): string {
  const days = Math.floor((now - Date.parse(iso)) / DAY_MS);
  if (Number.isNaN(days)) return "at an unknown time";
  if (days < 1) return "in the last day";
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

/** The facts behind how far to trust one score. Never a made-up percentage. */
export function RestsOn({ facts, judgement, pricedAt, researchedAt }: { facts: Reliability; judgement: Judgement; pricedAt: string; researchedAt: string }) {
  const [now] = useState(() => Date.now());
  const parts = [
    `${facts.answered} of ${facts.countable} counted answers`,
    facts.reports.length ? `read: ${facts.reports.join(", ")}` : "none of the company's own reports read",
    ...(facts.removed ? [`${facts.removed} ${facts.removed === 1 ? "claim" : "claims"} removed by the checker`] : []),
    `researched ${age(researchedAt, now)}`,
    `price from ${age(pricedAt, now)}`,
  ];
  return (
    <p className="text-xs text-muted-foreground break-words">
      <span className="font-medium text-foreground">Evidence: {EVIDENCE_LABELS[judgement.evidence].toLowerCase()}.</span> Rests on {parts.join(" · ")}
    </p>
  );
}
