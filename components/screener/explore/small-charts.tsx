"use client";

import { useMemo, useState } from "react";
import { formatChartValue, formatPeerValue, getPeerColumn } from "@/lib/peer-columns";
import type { Explored, Picked } from "@/lib/screener/explore";
import { bins, scaleOf } from "@/lib/screener/shapes";
import { median } from "@/lib/sentiment/numbers";
import { cn } from "@/lib/utils";
import { figure, figures, spotOf, toggled, withRange, type ChartProps } from "./shared";

const BARS = 24;

/** How many companies stand where. Dragging across keeps that part. */
export function Spread({ companies, chosen, picked, onPick, metricKey }: ChartProps & { metricKey: string }) {
  const column = getPeerColumn(metricKey)!;
  const [drag, setDrag] = useState<[number, number] | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const values = useMemo(() => figures(companies, column), [companies, column]);
  const scale = useMemo(() => scaleOf(values), [values]);
  const all = useMemo(() => bins(values, scale, BARS), [values, scale]);
  const kept = useMemo(() => (chosen ? bins(figures(companies.filter((c) => chosen.has(c.symbol)), column), scale, BARS) : all), [companies, chosen, column, scale, all]);
  const most = Math.max(1, ...all);
  const range = drag ? [...drag].sort((a, b) => a - b) : picked.ranges[metricKey]?.map(scale.place);
  const part = (e: React.PointerEvent) => Math.min(1, Math.max(0, spotOf(e).x / e.currentTarget.getBoundingClientRect().width));

  function finish() {
    if (!drag) return;
    const [a, b] = [...drag].sort((x, y) => x - y);
    setDrag(null);
    onPick(withRange(picked, metricKey, b - a < 0.02 ? null : [a <= 0.005 ? -1e15 : scale.value(a), b >= 0.995 ? 1e15 : scale.value(b)]));
  }
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className="relative flex min-h-0 flex-1 cursor-col-resize touch-pan-y items-end gap-0.5"
        role="img"
        aria-label={`${values.length} companies by ${column.label}, the middle one at ${values.length ? formatChartValue(column, median(values)) : "nothing"}`}
        onPointerDown={(e) => { if (e.pointerType === "mouse") e.currentTarget.setPointerCapture(e.pointerId); const p = part(e); setDrag([p, p]); }}
        onPointerMove={(e) => { const p = part(e); setOver(Math.min(BARS - 1, Math.floor(p * BARS))); if (drag) setDrag([drag[0], p]); }}
        onPointerUp={finish}
        onPointerCancel={() => setDrag(null)}
        onPointerLeave={() => setOver(null)}
      >
        {range && <div className="pointer-events-none absolute inset-y-0 rounded-sm bg-chart-1/15 ring-1 ring-chart-1/60" style={{ left: `${range[0] * 100}%`, width: `${Math.max(0.5, (range[1] - range[0]) * 100)}%` }} />}
        {all.map((count, i) => (
          <div key={i} className="relative h-full flex-1">
            <div className={cn("absolute inset-x-0 bottom-0 rounded-t-sm bg-chart-1/25 transition-[height] duration-300 motion-reduce:transition-none", over === i && "bg-chart-1/40")} style={{ height: `${(count / most) * 100}%` }} />
            <div className="absolute inset-x-0 bottom-0 rounded-t-sm bg-chart-1 transition-[height] duration-300 motion-reduce:transition-none" style={{ height: `${(kept[i] / most) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between gap-2 border-t pt-1 text-[11px] text-muted-foreground tabular-nums">
        <span>{formatChartValue(column, scale.low)}</span>
        <span className="truncate">
          {over !== null
            ? `${kept[over]} at ${formatChartValue(column, scale.value(over / BARS))} to ${formatChartValue(column, scale.value((over + 1) / BARS))}`
            : values.length > 0 && `Middle ${formatChartValue(column, median(values))}`}
        </span>
        <span>{formatChartValue(column, scale.high)}</span>
      </div>
    </div>
  );
}

interface Bar { key: string; name: string; value: number; text: string; note?: string; on?: boolean }

/** Bars from the zero line, each one a button. */
function Bars({ bars, onClick }: { bars: Bar[]; onClick: (key: string) => void }) {
  const low = Math.min(0, ...bars.map((b) => b.value));
  const high = Math.max(0, ...bars.map((b) => b.value));
  const wide = high - low || 1;
  if (!bars.length) return <p className="text-xs text-muted-foreground">No company here has this figure.</p>;
  return (
    <ul className="@container h-full space-y-0.5 overflow-y-auto pr-1">
      {bars.map((b) => (
        <li key={b.key}>
          <button type="button" aria-pressed={b.on} onClick={() => onClick(b.key)} className={cn("grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 rounded @2xs:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_auto] px-1 py-1 text-left text-xs hover:bg-muted", b.on && "bg-muted")}>
            <span className="truncate" title={b.name}>{b.name}{b.note && <span className="text-muted-foreground"> {b.note}</span>}</span>
            <span className="relative order-last col-span-2 h-1.5 @2xs:order-none @2xs:col-span-1 @2xs:h-2.5">
              <span className={cn("absolute inset-y-0 rounded-sm transition-all duration-300 motion-reduce:transition-none", b.value < 0 ? "bg-loss" : "bg-chart-1")} style={{ left: `${((Math.min(0, b.value) - low) / wide) * 100}%`, width: `${Math.max(1, (Math.abs(b.value) / wide) * 100)}%` }} />
            </span>
            <span className="min-w-16 text-right tabular-nums">{b.text}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const TOP = 10;

export function TopCompanies({ companies, chosen, open, onOpen, metricKey }: ChartProps & { metricKey: string }) {
  const column = getPeerColumn(metricKey)!;
  const bars = useMemo(() => companies
    .filter((c) => (!chosen || chosen.has(c.symbol)) && figure(c, column) !== null)
    .sort((a, b) => (figure(b, column)! - figure(a, column)!) * (column.invert ? -1 : 1))
    .slice(0, TOP)
    .map((c) => ({ key: c.symbol, name: c.name, value: figure(c, column)!, text: formatPeerValue(column, c[column.key] as number) })), [companies, chosen, column]);
  return <Bars bars={bars.map((b) => ({ ...b, on: b.key === open }))} onClick={onOpen} />;
}

/** With fewer companies the middle one says little about an industry. */
const LEAST = 3;
const MOST_INDUSTRIES = 14;

export function Industries({ companies, picked, onPick, metricKey }: Pick<ChartProps, "companies" | "onPick"> & { picked: Picked; metricKey: string }) {
  const column = getPeerColumn(metricKey)!;
  const bars = useMemo(() => {
    const groups = new Map<string, Explored[]>();
    for (const c of companies) groups.set(c.industry, [...(groups.get(c.industry) ?? []), c]);
    const most = Math.max(0, ...[...groups.values()].map((list) => list.length));
    const least = most >= LEAST ? LEAST : 1;
    return [...groups]
      .map(([name, list]) => ({ name, values: figures(list, column) }))
      .filter((g) => g.values.length >= least)
      .sort((a, b) => b.values.length - a.values.length)
      .slice(0, MOST_INDUSTRIES)
      .map((g) => ({ key: g.name, name: g.name, note: String(g.values.length), value: median(g.values), text: formatChartValue(column, median(g.values)) }))
      .sort((a, b) => (b.value - a.value) * (column.invert ? -1 : 1));
  }, [companies, column]);
  return <Bars bars={bars.map((b) => ({ ...b, on: picked.industries.includes(b.key) }))} onClick={(name) => onPick(toggled(picked, name))} />;
}
