import { ChevronDownIcon, ChevronUpIcon, ChevronsDownIcon, ChevronsUpIcon, CircleHelpIcon, MinusIcon } from "lucide-react";
import { TONE } from "@/components/research/tone";
import { SEGMENTS, type SegmentId } from "@/lib/portfolio/segments";
import type { Sentiment } from "@/lib/portfolio/types";
import { SENTIMENT_LABEL, toneOfHealth, toneOfSentiment } from "@/lib/portfolio/view";

const ICON: Record<Sentiment, typeof MinusIcon> = {
  very_bullish: ChevronsUpIcon, bullish: ChevronUpIcon, neutral: MinusIcon, bearish: ChevronDownIcon, very_bearish: ChevronsDownIcon, not_enough_data: CircleHelpIcon,
};

export function SentimentPill({ sentiment, large = false }: { sentiment: Sentiment; large?: boolean }) {
  const Icon = ICON[sentiment];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap ${TONE[toneOfSentiment(sentiment)].soft} ${large ? "px-4 py-1.5 text-lg" : "px-2.5 py-1 text-xs"}`}>
      <Icon className={large ? "size-5" : "size-3.5"} aria-hidden /> {SENTIMENT_LABEL[sentiment]}
    </span>
  );
}

/** A labelled bar from 0 to 100, with the middle marked: left of it is more bad than good. */
export function Meter({ label, score, note }: { label: string; score: number | null; note?: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium text-r-ink">{label}</span>
        <span className="font-mono text-r-ink tabular-nums">{score ?? "–"}</span>
      </div>
      <div className="relative mt-1.5 h-2 rounded-full bg-r-line" aria-hidden>
        {score !== null && <div className={`h-full rounded-full ${TONE[toneOfHealth(score)].bg}`} style={{ width: `${Math.max(score, 2)}%` }} />}
        <span className="absolute -top-1 left-1/2 h-4 w-px bg-r-soft/60" />
      </div>
      {note && <p className="mt-1.5 text-xs text-r-soft">{note}</p>}
    </div>
  );
}

/** Six small columns, one per segment, always in the same order. */
export function SegmentBars({ segments }: { segments: { id: SegmentId; score: number | null }[] }) {
  const scores = new Map(segments.map((s) => [s.id, s.score]));
  const words = SEGMENTS.map((s) => `${s.label} ${scores.get(s.id) ?? "not scored"}`).join(", ");
  return (
    <div className="flex h-9 items-end gap-0.5" role="img" aria-label={words}>
      {SEGMENTS.map((s) => {
        const score = scores.get(s.id) ?? null;
        return (
          <span key={s.id} title={`${s.label}: ${score ?? "not scored"}`} className={`flex h-full w-3.5 items-end overflow-hidden rounded-sm bg-r-line/70 ${score === null ? "research-hatch" : ""}`}>
            {score !== null && <span className={`w-full rounded-t-sm ${TONE[toneOfHealth(score)].bg}`} style={{ height: `${Math.max(score, 4)}%` }} />}
          </span>
        );
      })}
    </div>
  );
}
