"use client";

import { useMemo } from "react";
import { formatChartValue } from "@/lib/peer-columns";
import type { Condition, Explored, Step } from "@/lib/screener/explore";
import { bins, scaleOf } from "@/lib/screener/shapes";
import { cn } from "@/lib/utils";
import { figures } from "./shared";

const BARS = 28;
/** Three figures are enough for a filter, and short enough to read in the query. */
const tidy = (v: number) => (Math.abs(v) < 0.001 ? 0 : Number(v.toPrecision(3)));

function FilterSlider({ condition, value, pool, step, onSlide, onDone }: {
  condition: Condition; value: number; pool: Explored[]; step?: Step; onSlide: (value: number) => void; onDone: () => void;
}) {
  const { column, op } = condition.slider!;
  const values = useMemo(() => figures(pool, column), [pool, column]);
  const scale = useMemo(() => scaleOf(values), [values]);
  const heights = useMemo(() => bins(values, scale, BARS), [values, scale]);
  const most = Math.max(1, ...heights);
  const at = scale.place(value);
  const keeps = (i: number) => (op.startsWith(">") ? (i + 0.5) / BARS >= at : (i + 0.5) / BARS <= at);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="truncate font-medium" title={column.about}>{column.label}</span>
        <span className="shrink-0 tabular-nums">{op} {formatChartValue(column, value)}</span>
      </div>
      <div className="mt-1.5 flex h-9 items-end gap-px" aria-hidden>
        {heights.map((h, i) => <span key={i} className={cn("flex-1 rounded-t-[2px] transition-colors", keeps(i) ? "bg-chart-1" : "bg-muted-foreground/25")} style={{ height: `${Math.max(h ? 6 : 0, (h / most) * 100)}%` }} />)}
      </div>
      <input
        type="range" min={0} max={1000} value={Math.round(at * 1000)}
        aria-label={`${column.label} ${op}`} aria-valuetext={formatChartValue(column, value)}
        onChange={(e) => onSlide(tidy(scale.value(Number(e.target.value) / 1000)))}
        onPointerUp={onDone} onKeyUp={onDone} onBlur={onDone}
        className="-mt-1 block h-4 w-full cursor-grab accent-chart-1 active:cursor-grabbing"
      />
      {step && step.onlyThis > 0 && <p className="text-[11px] text-muted-foreground">{step.onlyThis.toLocaleString("en-IN")} more miss only this one</p>}
    </div>
  );
}

export function Filters({ conditions, values, pool, steps, onSlide, onDone }: {
  conditions: Condition[]; values: number[]; pool: Explored[]; steps: Step[]; onSlide: (index: number, value: number) => void; onDone: () => void;
}) {
  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <h3 className="text-sm font-medium">Your filters</h3>
      {conditions.map((c, i) => c.slider
        ? <FilterSlider key={i} condition={c} value={values[i]} pool={pool} step={steps[i]} onSlide={(v) => onSlide(i, v)} onDone={onDone} />
        : <p key={i} className="rounded-md bg-muted px-2 py-1.5 text-xs break-words">{c.text}<span className="block text-[11px] text-muted-foreground">Change this one in the query above.</span></p>)}
      {conditions.length === 0 && <p className="text-xs text-muted-foreground">Add a condition to the query, such as ROE &gt; 15, to get a slider here.</p>}
    </div>
  );
}

/** Everyone on the left, those left after each condition to the right. */
export function Funnel({ from, total, steps }: { from: string; total: number; steps: Step[] }) {
  const all = [{ text: from, left: total }, ...steps];
  return (
    <ol className="flex gap-1 overflow-x-auto pb-1" aria-label="What each condition leaves">
      {all.map((s, i) => {
        const lost = i ? all[i - 1].left - s.left : 0;
        return (
          <li key={i} className="relative min-w-28 flex-1 overflow-hidden rounded-lg border bg-card px-3 py-2">
            <span className="absolute inset-x-0 bottom-0 bg-chart-1/15 transition-[height] duration-500 motion-reduce:transition-none" style={{ height: `${total ? (s.left / total) * 100 : 0}%` }} aria-hidden />
            <span className="relative block text-lg leading-tight font-semibold tabular-nums">{s.left.toLocaleString("en-IN")}</span>
            <span className="relative block truncate text-[11px] text-muted-foreground" title={s.text}>{s.text}</span>
            {lost > 0 && <span className="relative block text-[11px] text-muted-foreground tabular-nums">−{lost.toLocaleString("en-IN")}</span>}
          </li>
        );
      })}
    </ol>
  );
}
