"use client";

import { differenceInDays } from "date-fns";
import { cn } from "@/lib/utils";
import type { Confidence, Report } from "@/lib/sentiment/types";
import { scoreBreakdown, signed, summaryLine, toneText, VERDICT_LABEL, VERDICT_SIGN } from "@/lib/sentiment/view";
import { CountUp } from "./count-up";
import { Dial } from "./dial";
import { TiltCard } from "@/components/visual/tilt-card";

const GLOW = {
  1: "from-gain/30 via-gain/10",
  0: "from-muted-foreground/15 via-transparent",
  [-1]: "from-loss/30 via-loss/10",
} as const;

const TEXT = { 1: "text-gain-text", 0: "text-foreground", [-1]: "text-loss" } as const;

const LEVEL: Record<Confidence, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 };

function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border bg-background/60 px-3 py-1 text-sm backdrop-blur">
      <span className="flex items-end gap-0.5" aria-hidden>
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={cn("w-1 rounded-sm", n <= LEVEL[confidence] ? "bg-foreground" : "bg-muted-foreground/30")}
            style={{ height: `${4 + n * 3}px` }}
          />
        ))}
      </span>
      Confidence: {confidence.toLowerCase()}
    </span>
  );
}

/** The top of an analysis: the dial, the verdict, why in one line, and the four areas that make up the score. */
export function VerdictHero({ report }: { report: Report }) {
  const sign = Math.sign(VERDICT_SIGN[report.verdict]) as -1 | 0 | 1;
  const summary = summaryLine(report.pillars);
  const areas = report.score === null ? [] : scoreBreakdown(report.pillars);

  return (
    <section className="depth relative overflow-hidden rounded-3xl border bg-card">
      <div className={cn("pointer-events-none absolute inset-0 bg-linear-to-br to-transparent", GLOW[sign])} aria-hidden />
      <div className="relative grid items-center gap-6 p-5 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] md:p-8">
        <div className="dial-plate mx-auto flex w-full max-w-80 justify-center p-4">
          <Dial score={report.score} label="Overall score" />
        </div>
        <div className="space-y-3 text-center md:text-left">
          <p className="text-xs font-medium tracking-widest text-muted-foreground uppercase">Verdict</p>
          <h2 className={cn("text-4xl font-bold tracking-tight md:text-5xl", TEXT[sign])}>{VERDICT_LABEL[report.verdict]}</h2>
          {report.score !== null ? (
            <p className="text-lg">
              <span className="text-2xl font-semibold">
                <CountUp value={report.score} signed />
              </span>{" "}
              <span className="text-muted-foreground">on a scale from −100 to +100</span>
            </p>
          ) : (
            <p className="text-muted-foreground">Fewer than half the questions could be answered, so there is no score.</p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3 md:justify-start">
            <ConfidenceBadge confidence={report.confidence} />
            <a href="#step-verdict" className="text-sm font-medium text-primary hover:underline">
              See why
            </a>
          </div>
          {summary && report.score !== null && <p className="text-base">{summary}</p>}
          {report.cappedByRedFlag && <p className="text-sm">Held at Neutral because of a red flag.</p>}
          {!report.researchIncluded && (
            <p className="text-sm text-muted-foreground">
              Based on financials only; policy, competition and management not yet researched.
            </p>
          )}
          {differenceInDays(new Date(), new Date(report.createdAt)) > 30 && (
            <p className="text-sm text-muted-foreground">This report may be out of date.</p>
          )}
        </div>
      </div>

      {areas.length > 0 && (
        <ul className="relative grid grid-cols-1 gap-px border-t bg-border sm:grid-cols-2 lg:grid-cols-4">
          {areas.map((area) => (
            <li key={area.id} className="bg-card/95">
              <TiltCard max={4} className="flex h-full items-center gap-3 p-4">
              <Dial score={area.score} size="sm" label={area.label} />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium" title={area.label}>
                  {area.label}
                </p>
                <p className="text-xs text-muted-foreground">
                  Area <span className="tabular-nums">{signed(area.score)}</span> · weight {Math.round(area.weight)}%
                </p>
                <p className={cn("text-sm font-semibold tabular-nums", toneText(area.points))}>
                  {signed(area.points)} points
                </p>
              </div>
              </TiltCard>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
