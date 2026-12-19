import { cn } from "@/lib/utils";
import { bandLabel, bandTone, type Band } from "@/lib/equity/view";

const TEXT = { gain: "text-gain", neutral: "text-amber-500", loss: "text-loss", muted: "text-muted-foreground" } as const;
const CX = 100;
const CY = 100;
const R = 80;

const point = (value: number, radius: number) => {
  const angle = ((value / 100) * 180 - 90) * (Math.PI / 180);
  return [CX + radius * Math.sin(angle), CY - radius * Math.cos(angle)];
};
const arc = (from: number, to: number) => {
  const [x1, y1] = point(from, R);
  const [x2, y2] = point(to, R);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${R} ${R} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
};

/** A half-circle from 0 to 100 banded at 45 and 65. With no total there is no needle and no number. */
export function ScoreDial({ score, band }: { score: number | null; band: Band }) {
  const tone = TEXT[bandTone(band)];
  const label = score === null ? "No score" : `Research score ${score} out of 100, ${bandLabel(band)}`;
  return (
    <div className="w-full max-w-64">
      <svg viewBox="0 0 200 118" className="block w-full" role="img" aria-label={label}>
        <path d={arc(0.8, 44.2)} className="fill-none stroke-loss/70" strokeWidth={16} />
        <path d={arc(45.8, 64.2)} className="fill-none stroke-amber-500/70" strokeWidth={16} />
        <path d={arc(65.8, 99.2)} className="fill-none stroke-gain/70" strokeWidth={16} />
        {score !== null && (
          <line
            x1={CX} y1={CY} x2={point(score, R - 22)[0]} y2={point(score, R - 22)[1]}
            className="stroke-foreground" strokeWidth={3} strokeLinecap="round"
          />
        )}
        <circle cx={CX} cy={CY} r={5} className="fill-foreground" />
        <text x={CX - R} y={118} textAnchor="middle" className="fill-muted-foreground text-[9px]">0</text>
        <text x={CX + R} y={118} textAnchor="middle" className="fill-muted-foreground text-[9px]">100</text>
      </svg>
      <p className={cn("-mt-1 text-center text-5xl font-bold tabular-nums", tone)}>
        {score ?? "—"}
        {score !== null && <span className="text-lg font-medium text-muted-foreground"> / 100</span>}
      </p>
    </div>
  );
}
