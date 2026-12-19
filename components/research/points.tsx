"use client";

import { useState } from "react";
import { AlertTriangleIcon, CheckIcon } from "lucide-react";
import { Refs } from "@/components/research/refs";
import { figuresIn, splitPoint } from "@/lib/equity/points";
import type { EquityReport } from "@/lib/equity/types";

type Claim = EquityReport["thesisFor"][number];
export type PointStyle = "numbered" | "good" | "bad" | "timeline";

const LONG = 240; // a detail longer than this is folded until asked for

/** The text with its amounts and percentages set in bold. */
function WithFigures({ text }: { text: string }) {
  return (
    <>
      {figuresIn(text).map((part, i) =>
        part.figure ? (
          <strong key={i} className="font-semibold whitespace-nowrap text-r-ink tabular-nums">{part.text}</strong>
        ) : (
          <span key={i}>{part.text}</span>
        )
      )}
    </>
  );
}

function Marker({ style, index }: { style: PointStyle; index: number }) {
  if (style === "good") return <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-r-good/15 text-r-good"><CheckIcon className="size-3.5" aria-hidden /></span>;
  if (style === "bad") return <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-r-bad/15 text-r-bad"><AlertTriangleIcon className="size-3.5" aria-hidden /></span>;
  if (style === "timeline") return <span className="relative z-10 mt-2 size-3 shrink-0 rounded-full border-2 border-r-accent bg-r-raised" aria-hidden />;
  return <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-r-accent/10 font-mono text-xs font-semibold text-r-accent">{index + 1}</span>;
}

function Point({ claim, numbers, style, index }: { claim: Claim; numbers: Map<string, number>; style: PointStyle; index: number }) {
  const { lead, rest } = splitPoint(claim.text);
  const folded = rest.length > LONG;
  const [open, setOpen] = useState(false);
  return (
    <li className="relative flex gap-3.5 print:break-inside-avoid">
      <Marker style={style} index={index} />
      <div className="min-w-0 max-w-prose">
        <p className="text-base leading-snug font-semibold text-r-ink"><WithFigures text={lead} /></p>
        {rest && (
          <p className={`mt-1.5 text-sm leading-relaxed text-r-soft ${folded && !open ? "line-clamp-3 print:line-clamp-none" : ""}`}>
            <WithFigures text={rest} />
          </p>
        )}
        {folded && (
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-1 text-xs font-medium text-r-accent hover:underline print:hidden">
            {open ? "Show less" : "Read more"}
          </button>
        )}
        <Refs cites={claim.citations} numbers={numbers} className="mt-2 block" />
      </div>
    </li>
  );
}

/** The points of one section: a bold first sentence, the detail under it in a lighter tone, figures in bold, and sources as numbers. */
export function Points({ items, numbers, style }: { items: Claim[]; numbers: Map<string, number>; style: PointStyle }) {
  if (!items.length) return <p className="text-sm text-r-soft">Nothing found.</p>;
  return (
    <ul className={`relative space-y-6 ${style === "timeline" ? "before:absolute before:top-3 before:bottom-3 before:left-[5px] before:w-px before:bg-r-line" : ""}`}>
      {items.map((claim, i) => (
        <Point key={i} claim={claim} numbers={numbers} style={style} index={i} />
      ))}
    </ul>
  );
}

/** A stated plan from the documents: when, in a label, then what, with who said it and where. */
export function Plan({ statement, period, speaker, quarter }: { statement: string; period: string; speaker: string; quarter: string }) {
  const { lead, rest } = splitPoint(statement);
  return (
    <li className="relative flex gap-3.5 print:break-inside-avoid">
      <span className="relative z-10 mt-2 size-3 shrink-0 rounded-full border-2 border-r-accent bg-r-accent" aria-hidden />
      <div className="min-w-0 max-w-prose">
        <p className="mb-1 inline-block rounded-full bg-r-accent/10 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-r-accent">{period}</p>
        <p className="text-base leading-snug font-semibold text-r-ink"><WithFigures text={lead} /></p>
        {rest && <p className="mt-1.5 text-sm leading-relaxed text-r-soft"><WithFigures text={rest} /></p>}
        <p className="mt-1.5 text-[11px] text-r-soft">{speaker} · said in {quarter}</p>
      </div>
    </li>
  );
}
