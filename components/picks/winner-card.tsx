import Link from "next/link";
import { AlertTriangleIcon, ArrowRightIcon } from "lucide-react";
import { countedGroups } from "@/lib/picks/score";
import type { GroupId, JudgeOptions } from "@/lib/picks/score-types";
import { settingsQuery } from "@/lib/picks/url";
import { valuationSentence } from "@/lib/picks/valuation";
import { VERDICT_STYLES } from "@/lib/picks/verdict-labels";
import type { Winner } from "@/lib/picks/winners";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { HOLD_OPTIONS } from "./labels";
import { CloseCall, RestsOn, VerdictBadge } from "./verdict-parts";

const BARS: { id: GroupId; label: string }[] = [
  { id: "record", label: "Record" },
  { id: "growth", label: "Growth" },
  { id: "technicals", label: "Price trend" },
  { id: "news", label: "News" },
];

const holdLabel = (hold: JudgeOptions["hold"]) => HOLD_OPTIONS.find((o) => o.value === hold)!.label.toLowerCase();

export function WinnerCardView({ rank, winner, runId, settings }: { rank: number; winner: Winner; runId: string; settings: JudgeOptions }) {
  const { card, judgement, otherHolds, worry, serious, facts } = winner;
  const scores = new Map(countedGroups(card).map((g) => [g.id, g.score]));

  return (
    <article className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <span className="text-xl font-semibold text-muted-foreground tabular-nums" aria-label={`Place ${rank}`}>{rank}</span>
          <div className="min-w-0 space-y-1">
            <h2 className="text-base leading-snug font-semibold break-words">
              {card.name} <span className="font-mono text-xs font-normal text-muted-foreground">{card.symbol}</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <VerdictBadge verdict={judgement.verdict} />
              {card.reused && <Badge variant="secondary" className="text-[11px]">Reused, no credit spent</Badge>}
              {card.industry && <span className="text-xs text-muted-foreground">{card.industry}</span>}
            </div>
          </div>
        </div>
        <p className="shrink-0 text-2xl font-semibold tabular-nums">
          {judgement.total ?? "—"}
          {judgement.total !== null && <span className="text-xs font-normal text-muted-foreground"> / 100</span>}
        </p>
      </div>

      {card.headline && <p className="text-sm break-words">{card.headline.text}</p>}
      <p className="text-sm text-muted-foreground break-words">{judgement.reason}</p>
      <CloseCall judgement={judgement} />
      <p className="text-sm break-words"><span className="font-medium">Price:</span> {valuationSentence(card.valuation)}</p>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {BARS.map(({ id, label }) => {
          const score = scores.get(id) ?? null;
          return (
            <div key={id} className="space-y-1">
              <dt className="flex justify-between text-xs text-muted-foreground">
                {label}
              </dt>
              <dd className="flex items-center gap-2 text-xs tabular-nums">
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  {score !== null && <span className="block h-full rounded-full bg-primary" style={{ width: `${score}%` }} />}
                </span>
                {score === null ? "Not scored" : Math.round(score)}
              </dd>
            </div>
          );
        })}
      </dl>

      {worry && <p className="text-sm break-words"><span className="font-medium">Main worry:</span> {worry}</p>}
      {serious.length > 0 && (
        <ul aria-label="Serious matters" className="space-y-1.5 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs">
          {serious.map((text) => (
            <li key={text} className="flex items-start gap-2">
              <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-hidden="true" />
              <span className="min-w-0 break-words">{text}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <RestsOn facts={facts} judgement={judgement} pricedAt={card.pricedAt} researchedAt={card.researchedAt} />
          {judgement.riskNote && <p className="text-xs text-muted-foreground">{judgement.riskNote}</p>}
          {otherHolds.map(({ hold, verdict }) => (
            <p key={hold} className="text-xs text-muted-foreground">
              Held {holdLabel(hold)}, this would be “{VERDICT_STYLES[verdict].label}”.
            </p>
          ))}
        </div>
        <Link
          href={`/ready-to-buy/run/${encodeURIComponent(runId)}/${encodeURIComponent(card.symbol)}${settingsQuery(settings)}`}
          className={buttonVariants({ variant: "outline", size: "sm", className: "shrink-0 self-start sm:self-auto" })}
        >
          Read report<span className="sr-only"> on {card.name}</span>
          <ArrowRightIcon />
        </Link>
      </div>
    </article>
  );
}
