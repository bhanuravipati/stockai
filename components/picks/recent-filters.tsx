"use client";

import type { ReactNode } from "react";
import { isFiltered, NO_FILTER, type RecentFilter } from "@/lib/picks/recent-filter";
import type { Verdict } from "@/lib/picks/score-types";
import { VALUATION_LABELS, type ValuationLabel } from "@/lib/picks/valuation";
import { VERDICT_STYLES } from "@/lib/picks/verdict-labels";
import { Button } from "@/components/ui/button";

const SCORES = [50, 65, 80];

function Choice({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1 text-xs text-muted-foreground">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm text-foreground">
        <option value="">Any</option>
        {children}
      </select>
    </label>
  );
}

export function RecentFilters({ industries, value, onChange }: { industries: string[]; value: RecentFilter; onChange: (filter: RecentFilter) => void }) {
  const set = (change: Partial<RecentFilter>) => onChange({ ...value, ...change });
  // What the link asks for stays visible, even when no run has it.
  const names = value.industry && !industries.includes(value.industry) ? [value.industry, ...industries] : industries;
  const scores = value.min && !SCORES.includes(value.min) ? [...SCORES, value.min].sort((a, b) => a - b) : SCORES;

  return (
    <div role="group" aria-label="Filter recent runs" className="grid grid-cols-2 items-end gap-3 md:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
      <Choice label="Industry" value={value.industry ?? ""} onChange={(v) => set({ industry: v || null })}>
        {names.map((name) => <option key={name}>{name}</option>)}
      </Choice>
      <Choice label="Confidence score" value={value.min ? String(value.min) : ""} onChange={(v) => set({ min: v ? Number(v) : null })}>
        {scores.map((score) => <option key={score} value={score}>{score} or more</option>)}
      </Choice>
      <Choice label="Verdict" value={value.verdict ?? ""} onChange={(v) => set({ verdict: (v || null) as Verdict | null })}>
        {Object.entries(VERDICT_STYLES).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
      </Choice>
      <Choice label="Valuation" value={value.valuation ?? ""} onChange={(v) => set({ valuation: (v || null) as ValuationLabel | null })}>
        {Object.entries(VALUATION_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </Choice>
      <Button size="sm" variant="ghost" disabled={!isFiltered(value)} onClick={() => onChange(NO_FILTER)}>Clear filters</Button>
    </div>
  );
}
