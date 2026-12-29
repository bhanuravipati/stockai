/** Small pieces the walkthrough steps share. */
import type { ReactNode } from "react";
import { STEP_IDS, type StepId } from "@/lib/sentiment/progress";
import type { Source } from "@/lib/sentiment/types";
import { signed, toneText } from "@/lib/sentiment/view";
import { cn } from "@/lib/utils";
import { Reveal } from "@/components/visual/reveal";

export function Step({ id, title, aside, children }: { id: StepId; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={`step-${id}`} className="relative scroll-mt-20">
      <Reveal>
        <div className="glass depth rounded-2xl border p-4 md:p-6">
      <span
        className="absolute top-4 -left-10 flex size-8 items-center justify-center rounded-full border-2 border-primary/60 bg-background text-sm font-semibold shadow-md md:top-6"
        aria-hidden
      >
        {STEP_IDS.indexOf(id) + 1}
      </span>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-semibold">{title}</h3>
        {aside && <div className="text-sm text-muted-foreground">{aside}</div>}
      </div>
      {children}
        </div>
      </Reveal>
    </section>
  );
}

export const NotRecorded = () => <p className="text-sm text-muted-foreground">Not recorded for this report.</p>;

export function SourceLinks({ ids, sources }: { ids: string[]; sources: Source[] }) {
  const mine = sources.filter((s) => ids.includes(s.id));
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
      {mine.map((s, i) => (
        <a
          key={s.id}
          href={s.url}
          title={s.title}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded bg-muted px-1.5 text-xs text-muted-foreground hover:text-primary"
        >
          {s.id === "yahoo" ? "Yahoo" : `Source ${i + 1}`}
        </a>
      ))}
    </span>
  );
}

/** A bar from the middle: right for good, left for bad. The number is always shown beside it. */
export function PolarBar({ value, max, className }: { value: number | null; max: number; className?: string }) {
  const half = value === null ? 0 : (Math.min(Math.abs(value), max) / max) * 50;
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="relative h-2 w-28 shrink-0 rounded-full bg-muted" aria-hidden>
        <span className="absolute inset-y-[-2px] left-1/2 w-px bg-border" />
        {value !== null && value !== 0 && (
          <span
            className={cn("absolute inset-y-0", value > 0 ? "left-1/2 rounded-r-full bg-gain" : "right-1/2 rounded-l-full bg-loss")}
            style={{ width: `${half}%` }}
          />
        )}
      </span>
      <span className={cn("w-9 text-right text-sm font-semibold tabular-nums", toneText(value))}>
        {value === null ? "—" : signed(value)}
      </span>
    </span>
  );
}
