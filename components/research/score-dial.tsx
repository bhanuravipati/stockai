import { bandLabel, type Band } from "@/lib/equity/view";
import { TONE, toneOfBand } from "./tone";

const SWEEP = 75; // 270 degrees of a circle, as a share of pathLength 100

/** A three-quarter ring that fills to the score, with the number in the middle. No total means an empty ring and a dash. */
export function ScoreDial({ score, band }: { score: number | null; band: Band }) {
  const tone = TONE[toneOfBand(band)];
  const filled = score === null ? 0 : (score / 100) * SWEEP;
  return (
    <div className="relative mx-auto aspect-square w-full max-w-72">
      <div
        className="absolute inset-6 rounded-full opacity-30 blur-3xl print:hidden"
        style={{ background: tone.var }}
        aria-hidden
      />
      <svg viewBox="0 0 120 120" className="relative size-full -rotate-[225deg]" role="img" aria-label={score === null ? "No score" : `Research score ${score} out of 100, ${bandLabel(band)}`}>
        <circle cx="60" cy="60" r="50" fill="none" pathLength="100" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${SWEEP} 100`} className="stroke-r-line" />
        {score !== null && (
          <circle
            cx="60" cy="60" r="50" fill="none" pathLength="100" strokeWidth="9" strokeLinecap="round"
            strokeDasharray={`${Math.max(filled, 0.5)} 100`} style={{ stroke: tone.var }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className={`font-display text-7xl leading-none font-semibold tabular-nums tracking-tight ${score === null ? "text-r-soft" : tone.text}`}>
          {score ?? "—"}
        </span>
        <span className="mt-1 text-xs font-medium tracking-[0.18em] text-r-soft uppercase">out of 100</span>
      </div>
    </div>
  );
}
