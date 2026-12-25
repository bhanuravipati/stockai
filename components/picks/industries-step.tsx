"use client";

import { useMemo } from "react";
import { MAX_INDUSTRIES } from "@/lib/picks/finalists";
import type { RankedRow } from "@/lib/picks/types";
import type { PickState } from "@/lib/picks/url";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { HOLD_OPTIONS, MAX_INSTRUCTIONS_LENGTH, RISK_OPTIONS } from "./labels";

interface IndustriesStepProps {
  matches: RankedRow[];
  dropped: string[];
  industryCounts: Record<string, number>;
  selectedIndustries: string[];
  onToggleIndustry: (industry: string) => void;
  hold: PickState["hold"];
  risk: PickState["risk"];
  onHoldChange: (hold: PickState["hold"]) => void;
  onRiskChange: (risk: PickState["risk"]) => void;
  instructions: string;
  onInstructionsChange: (value: string) => void;
}

interface IndustryGroup {
  sector: string;
  industries: {
    name: string;
    passed: number;
    total: number | null;
  }[];
}

export function IndustriesStep({
  matches,
  dropped,
  industryCounts,
  selectedIndustries,
  onToggleIndustry,
  hold,
  risk,
  onHoldChange,
  onRiskChange,
  instructions,
  onInstructionsChange,
}: IndustriesStepProps) {
  const droppedSet = useMemo(() => new Set(dropped), [dropped]);
  const selectedSet = useMemo(() => new Set(selectedIndustries), [selectedIndustries]);

  const { groups, noIndustryCount } = useMemo(() => {
    const sectorByIndustry = new Map<string, string>();
    const passedByIndustry = new Map<string, number>();
    let missingIndustry = 0;

    for (const row of matches) {
      if (droppedSet.has(row.company.symbol)) continue;
      const industry = row.company.industry;
      if (!industry) {
        missingIndustry += 1;
        continue;
      }
      if (!sectorByIndustry.has(industry)) {
        sectorByIndustry.set(industry, row.company.sector ?? "Other");
      }
      passedByIndustry.set(industry, (passedByIndustry.get(industry) ?? 0) + 1);
    }

    // Keep any already-selected industry visible so the user can untick it even if all its rows were dropped.
    for (const industry of selectedIndustries) {
      if (!sectorByIndustry.has(industry)) {
        sectorByIndustry.set(industry, "Other");
        passedByIndustry.set(industry, 0);
      }
    }

    const bySector = new Map<string, IndustryGroup["industries"]>();
    for (const [name, passed] of passedByIndustry.entries()) {
      const sector = sectorByIndustry.get(name) ?? "Other";
      const list = bySector.get(sector) ?? [];
      list.push({
        name,
        passed,
        total: typeof industryCounts[name] === "number" ? industryCounts[name] : null,
      });
      bySector.set(sector, list);
    }

    const sortedGroups: IndustryGroup[] = [...bySector.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([sector, industries]) => ({
        sector,
        industries: industries.sort((a, b) => b.passed - a.passed || a.name.localeCompare(b.name)),
      }));

    return { groups: sortedGroups, noIndustryCount: missingIndustry };
  }, [matches, droppedSet, industryCounts, selectedIndustries]);

  const overLimit = selectedIndustries.length > MAX_INDUSTRIES;
  const atLimit = selectedIndustries.length >= MAX_INDUSTRIES;

  return (
    <section aria-labelledby="step-industries-heading" className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="step-industries-heading" className="text-lg font-semibold tracking-tight">
            2. Industries
          </h2>
          <p className="text-sm text-muted-foreground">
            Pick up to {MAX_INDUSTRIES} industries to compare. Each industry keeps up to 3 top companies.
          </p>
        </div>
        <Badge variant={overLimit ? "destructive" : "secondary"}>
          {selectedIndustries.length} / {MAX_INDUSTRIES} chosen
        </Badge>
      </div>

      {overLimit && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          Too many industries are selected in this link ({selectedIndustries.length}). Untick some so at most {MAX_INDUSTRIES} remain.
        </div>
      )}

      {noIndustryCount > 0 && (
        <p className="text-xs text-muted-foreground">
          {noIndustryCount} matching {noIndustryCount === 1 ? "company has" : "companies have"} no industry listed and cannot be chosen.
        </p>
      )}

      {groups.length === 0 ? (
        <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No matching companies have an industry listed.
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.sector} className="space-y-2 rounded-lg border bg-card p-4">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {group.sector}
              </h3>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {group.industries.map((ind) => {
                  const checked = selectedSet.has(ind.name);
                  const disabled = !checked && atLimit;
                  return (
                    <label
                      key={ind.name}
                      className={cn(
                        "flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm transition-colors",
                        checked
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/50",
                        disabled && "cursor-not-allowed opacity-50 hover:bg-transparent"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => onToggleIndustry(ind.name)}
                        className="mt-0.5 size-4 shrink-0 accent-primary"
                      />
                      <span className="min-w-0 space-y-0.5">
                        <span className="block font-medium leading-snug">{ind.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {ind.total !== null
                            ? `${ind.passed} of ${ind.total} passed your screen`
                            : `${ind.passed} passed your screen`}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="picks-hold" className="block text-sm font-medium">
            How long would you hold?
          </label>
          <select
            id="picks-hold"
            value={hold}
            onChange={(e) => onHoldChange(e.target.value as PickState["hold"])}
            className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {HOLD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="picks-risk" className="block text-sm font-medium">
            How much risk do you accept?
          </label>
          <select
            id="picks-risk"
            value={risk}
            onChange={(e) => onRiskChange(e.target.value as PickState["risk"])}
            className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {RISK_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="picks-instructions" className="block text-sm font-medium">
              Anything we should look into? <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <span className="text-xs text-muted-foreground tabular-nums">
              {instructions.length} / {MAX_INSTRUCTIONS_LENGTH}
            </span>
          </div>
          <Textarea
            id="picks-instructions"
            value={instructions}
            maxLength={MAX_INSTRUCTIONS_LENGTH}
            onChange={(e) => onInstructionsChange(e.target.value.slice(0, MAX_INSTRUCTIONS_LENGTH))}
            placeholder="Topics or concerns you want checked later. Not included in copied links."
            className="min-h-20 text-sm"
          />
          <p className="text-xs text-muted-foreground">
            Kept in this browser tab only — never added to the link you share.
          </p>
        </div>
      </div>
    </section>
  );
}
