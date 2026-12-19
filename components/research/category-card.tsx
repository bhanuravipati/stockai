import { ChevronDownIcon } from "lucide-react";
import type { ScoreCategory } from "@/lib/equity/types";
import { categoryState } from "@/lib/equity/view";
import { TONE, toneOfScore } from "./tone";

function MiniRing({ score }: { score: number | null }) {
  const tone = TONE[toneOfScore(score)];
  return (
    <div className="relative size-12 shrink-0">
      <svg viewBox="0 0 36 36" className="size-full -rotate-90" aria-hidden>
        <circle cx="18" cy="18" r="15" fill="none" strokeWidth="3.5" className="stroke-r-line" />
        {score !== null && (
          <circle cx="18" cy="18" r="15" fill="none" pathLength="100" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${Math.max(score, 1)} 100`} style={{ stroke: tone.var }} />
        )}
      </svg>
      <span className={`absolute inset-0 flex items-center justify-center text-sm font-semibold tabular-nums ${score === null ? "text-r-soft" : "text-r-ink"}`}>
        {score ?? "–"}
      </span>
    </div>
  );
}

/** One of the nine categories. It opens to the signals behind its score, or to what was missing. */
export function CategoryCard({ category, sourceLabel }: { category: ScoreCategory; sourceLabel: (path: string, section: string) => string }) {
  const scored = categoryState(category) === "scored";
  return (
    <details className="group rounded-2xl border border-r-line bg-r-raised shadow-sm transition-shadow open:shadow-md print:break-inside-avoid print:shadow-none">
      <summary className="flex cursor-pointer list-none items-center gap-3.5 p-4 [&::-webkit-details-marker]:hidden">
        <MiniRing score={category.score} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-r-ink">{category.label}</p>
          <p className="text-xs text-r-soft">{scored ? `Counts for ${category.weight} of 100` : `Not scored · worth ${category.weight}`}</p>
        </div>
        <ChevronDownIcon className="size-4 shrink-0 text-r-soft transition-transform group-open:rotate-180 print:hidden" aria-hidden />
      </summary>
      <div className="space-y-3 border-t border-r-line px-4 py-3.5 text-sm">
        {category.signals.map((signal, i) => {
          const tone = TONE[toneOfScore(signal.points)];
          return (
            <div key={i} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-r-ink">
                  <span className="font-medium">{signal.label}</span>
                  <span className="text-r-soft"> · {signal.value}</span>
                  {signal.by === "ai" && <span className="ml-2 rounded-full bg-r-accent/12 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-r-accent uppercase">AI read</span>}
                </p>
                <span className="font-mono text-xs text-r-soft tabular-nums">{signal.points}</span>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-r-line" aria-hidden>
                <div className={`h-full rounded-full ${tone.bg}`} style={{ width: `${signal.points}%` }} />
              </div>
              {signal.comparedWith && <p className="text-xs text-r-soft">Compared with {signal.comparedWith}</p>}
              <p className="text-[11px] leading-snug text-r-soft/80">{signal.citations.map((c) => sourceLabel(c.filePath, c.sectionId)).join(" · ")}</p>
            </div>
          );
        })}
        {category.missing.length > 0 && (
          <p className="rounded-lg bg-r-surface px-3 py-2 text-xs leading-relaxed text-r-soft">
            <span className="font-medium text-r-ink">{scored ? "Left out: " : "Nothing to score from: "}</span>
            {category.missing.join("; ")}.
          </p>
        )}
        {!category.signals.length && !category.missing.length && <p className="text-r-soft">No signals.</p>}
      </div>
    </details>
  );
}
