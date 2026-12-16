"use client";

import { cn } from "@/lib/utils";
import { DIAL_BANDS, dialAngle, signed } from "@/lib/sentiment/view";
import { useMotionAllowed, useMounted } from "./use-motion";

const TONE = {
  [-2]: "stroke-loss",
  [-1]: "stroke-loss/45",
  0: "stroke-muted-foreground/25",
  1: "stroke-gain/45",
  2: "stroke-gain",
} as const;

const CX = 100;
const CY = 100;

function point(angle: number, radius: number) {
  const rad = (angle * Math.PI) / 180;
  return [CX + radius * Math.sin(rad), CY - radius * Math.cos(rad)];
}

function arc(from: number, to: number, radius: number) {
  const [x1, y1] = point(from, radius);
  const [x2, y2] = point(to, radius);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/**
 * A half-circle dial from -100 to +100, banded by verdict. With no score there is no needle.
 * Small dials leave out the end labels.
 */
export function Dial({ score, size = "lg", label }: { score: number | null; size?: "lg" | "sm"; label: string }) {
  const motion = useMotionAllowed();
  const mounted = useMounted();
  const large = size === "lg";
  const radius = 80;
  const width = large ? 18 : 22;
  const gap = large ? 1.2 : 2;
  const angle = score === null ? 0 : dialAngle(score);
  const shownAngle = motion && !mounted ? -90 : angle;

  return (
    <svg
      viewBox={large ? "0 0 200 122" : "0 0 200 110"}
      className={cn("block drop-shadow-[0_4px_6px_rgb(0_0_0/0.3)]", large ? "w-full max-w-72" : "w-16")}
      role="img"
      aria-label={score === null ? `${label}: no score` : `${label}: ${signed(score)} on a scale from −100 to +100`}
    >
      {DIAL_BANDS.map((band) => (
        <path
          key={band.label}
          d={arc(dialAngle(band.from) + gap, dialAngle(band.to) - gap, radius)}
          className={cn("fill-none", TONE[band.tone])}
          strokeWidth={width}
          strokeLinecap="butt"
        />
      ))}
      {large && <path d={arc(-90, 90, radius + width / 2 - 1.5)} className="fill-none stroke-white/35" strokeWidth={1.5} />}
      {score !== null && (
        <g
          style={{ transform: `rotate(${shownAngle}deg)`, transformOrigin: `${CX}px ${CY}px` }}
          className={motion ? "transition-transform duration-700 ease-out" : undefined}
        >
          <line x1={CX} y1={CY} x2={CX} y2={CY - radius + (large ? 4 : 0)} className="stroke-foreground" strokeWidth={large ? 4 : 9} strokeLinecap="round" />
        </g>
      )}
      <circle cx={CX} cy={CY} r={large ? 7 : 12} className="fill-foreground" />
      {score !== null && <circle cx={CX} cy={CY} r={large ? 3 : 5} className="fill-card" />}
      {large && (
        <>
          <text x={CX - radius} y={CY + 20} textAnchor="middle" className="fill-muted-foreground text-[10px]">−100</text>
          <text x={CX} y={CY + 20} textAnchor="middle" className="fill-muted-foreground text-[10px]">0</text>
          <text x={CX + radius} y={CY + 20} textAnchor="middle" className="fill-muted-foreground text-[10px]">+100</text>
        </>
      )}
    </svg>
  );
}
