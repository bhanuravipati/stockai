"use client";

import { ChevronDownIcon, InfoIcon } from "lucide-react";
import { ALL_WEIGHTS, GROUPS, countedGroups, judge, weightsForHold } from "@/lib/picks/score";
import type { Assessment } from "@/lib/picks/score-types";
import { valuation } from "@/lib/picks/valuation";
import { reliability } from "@/lib/picks/winners";
import type { CompanyOutput } from "@/lib/picks/types";
import { Badge } from "@/components/ui/badge";
import { RunSettings, useRunSettings } from "@/components/picks/run-settings";
import { CloseCall, RestsOn, ValuationTag, VerdictBadge } from "@/components/picks/verdict-parts";
import { LessCertain } from "@/components/picks/less-certain";
import { cn } from "@/lib/utils";

const ITEM_SCORE_WORDS: Record<string, string> = {
  "2": "very good +2",
  "1": "good +1",
  "0": "neutral 0",
  "-1": "bad -1",
  "-2": "very bad -2",
};

function itemScoreText(score: number | null): string {
  if (score === null) return "not answered";
  return ITEM_SCORE_WORDS[String(score)] ?? (score > 0 ? `+${score}` : String(score));
}

function barColor(score: number): string {
  if (score >= 65) return "bg-gain";
  if (score < 50) return "bg-loss";
  return "bg-amber-500";
}

export function ScoreBreakdown({
  assessment,
  redFlags,
  objections,
  research,
  isSample,
}: {
  assessment: Assessment;
  redFlags: CompanyOutput["redFlags"];
  objections: CompanyOutput["objections"];
  research: Pick<CompanyOutput, "answers" | "documents" | "byCode" | "removedByReview">;
  isSample: boolean;
}) {
  const [settings, change] = useRunSettings();
  const input = { groups: assessment.groups, risk: assessment.risk, redFlags, objections, research };
  const judgement = judge(input, settings);
  const weights = weightsForHold(settings.hold);
  const byId = new Map(countedGroups(input).map((g) => [g.id, g]));

  return (
    <section aria-labelledby="score-breakdown-heading" className="space-y-4 rounded-lg border bg-card p-4 sm:p-5">
      {isSample && (
        <div
          role="note"
          className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-foreground"
        >
          <InfoIcon className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <p className="font-medium">Sample data: this score is made up because no AI research has run yet.</p>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="score-breakdown-heading" className="text-base font-semibold">
              Confidence score
            </h2>
            <VerdictBadge verdict={judgement.verdict} />
            <ValuationTag {...valuation(assessment.valuation)} />
          </div>
          <p className="text-sm text-muted-foreground break-words">{judgement.reason}</p>
          {!!judgement.deduction && <p className="text-sm text-loss break-words">{judgement.deduction} points were taken off because a serious legal or conduct matter is still open.</p>}
          <CloseCall judgement={judgement} />
          {judgement.riskNote && <p className="text-xs text-muted-foreground">{judgement.riskNote}</p>}
        </div>

        <div className="shrink-0 sm:text-right">
          <div className="text-3xl font-semibold tracking-tight tabular-nums">
            {judgement.total === null ? "—" : judgement.total}
            {judgement.total !== null && (
              <span className="ml-0.5 text-sm font-normal text-muted-foreground">/ 100</span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            <span className="tabular-nums">{Math.round(judgement.coverage)}% of the score has an answer</span>
          </p>
          {judgement.evidenceNote && <p className="max-w-xs text-xs text-muted-foreground break-words sm:ml-auto">{judgement.evidenceNote}</p>}
        </div>
      </div>

      <div className="space-y-3 border-t border-border/60 pt-3">
        <RunSettings value={settings} onChange={change} />
        <RestsOn facts={reliability(research, research.removedByReview)} judgement={judgement} pricedAt={assessment.pricedAt} researchedAt={assessment.researchedAt} />
      </div>
      <p className="text-xs text-muted-foreground">
        Only answers that proved reliable in our checks count towards the score. The others are marked “Less certain” and move no points.
      </p>

      <div className="divide-y rounded-md border">
        {GROUPS.map(({ id, label }) => {
          const weight = weights[id];
          const group = byId.get(id);
          const score = group?.score ?? null;
          const items = group?.items ?? [];
          const displayScore = score === null ? null : Math.round(score);

          return (
            <details key={id} className="group">
              <summary className="flex cursor-pointer list-none flex-col gap-2 px-3 py-2.5 text-sm hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center justify-between gap-2 sm:w-44 sm:justify-start">
                  <span className="font-medium text-foreground">{label}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{weight ? `${Math.round((weight / ALL_WEIGHTS) * 100)}%` : ""}</span>
                </div>

                <div className="flex flex-1 items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    {displayScore !== null && (
                      <div
                        className={cn("h-full rounded-full", barColor(score!))}
                        style={{ width: `${Math.max(0, Math.min(100, displayScore))}%` }}
                      />
                    )}
                  </div>
                  <span className="w-20 text-right text-xs font-medium tabular-nums text-foreground">
                    {displayScore === null ? (items.some((i) => i.counted === false && i.score !== null) ? "Not counted" : "Not scored") : `${displayScore} / 100`}
                  </span>
                  <ChevronDownIcon
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </div>
              </summary>

              <div className="border-t bg-muted/20 px-3 py-2.5">
                {items.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No details recorded for this part.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {items.map((item) => (
                      <li key={item.id} className="space-y-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-foreground">{item.label}</span>
                          <span className="flex flex-wrap items-center gap-1.5">
                            {item.counted === false && item.score !== null && <LessCertain />}
                            <Badge variant="outline" className="text-[11px]">
                              {itemScoreText(item.score)}
                            </Badge>
                          </span>
                        </div>
                        <p className="text-muted-foreground break-words">{item.text}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}
