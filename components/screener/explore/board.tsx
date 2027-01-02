"use client";

import { useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, GripVerticalIcon, PlusIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Explored } from "@/lib/screener/explore";
import { boardIsFull, CHARTS, HEIGHTS, readBoard, WIDTHS, type BoardChart, type ChartKind } from "@/lib/screener/board";
import { OWN, type Own } from "@/lib/screener/pictures";
import { cn } from "@/lib/utils";
import { BookYears } from "./book-years";
import { Heatmap } from "./heatmap";
import { Lines } from "./lines";
import { MarketMap } from "./market-map";
import { OwnPicture } from "./own-picture";
import { MetricSelect } from "./parts";
import type { ChartProps } from "./shared";
import { Industries, Spread, TopCompanies } from "./small-charts";

const ROW = 200;
const GAP = 12;
const FIRST: Record<ChartKind, { keys: string[]; wide: number; tall: number }> = {
  map: { keys: ["peRatio", "roce"], wide: 8, tall: 2 }, spread: { keys: ["roe"], wide: 4, tall: 1 }, top: { keys: ["profitGrowth3y"], wide: 4, tall: 2 },
  industries: { keys: ["roce"], wide: 4, tall: 2 }, heat: { keys: ["return1y"], wide: 8, tall: 2 },
  lines: { keys: [], wide: 12, tall: 2 }, own: { keys: ["loop"], wide: 8, tall: 2 }, book: { keys: [], wide: 8, tall: 2 },
};
const closest = (choices: number[], to: number) => choices.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a));
const next = (choices: number[], now: number, by: number) => choices[Math.min(choices.length - 1, Math.max(0, choices.indexOf(now) + by))];

export function Board({ charts, starter, onChange, inRanges, lineKeys, ...shared }: ChartProps & {
  /** What "Start again" goes back to. */
  starter: string;
  lineKeys: string[];
  charts: BoardChart[]; onChange: (next: BoardChart[]) => void;
  /** Those inside the picked ranges, whatever industry they are in. */
  inRanges: Explored[];
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const change = (id: string, more: Partial<BoardChart>) => onChange(charts.map((c) => (c.id === id ? { ...c, ...more } : c)));
  function moveTo(id: string, at: number) {
    const chart = charts.find((c) => c.id === id);
    if (!chart || at < 0 || at >= charts.length) return;
    const rest = charts.filter((c) => c.id !== id);
    onChange([...rest.slice(0, at), chart, ...rest.slice(at)]);
  }

  /** The corner follows the pointer and settles on the nearest size. */
  function resize(event: React.PointerEvent, chart: BoardChart) {
    const card = event.currentTarget.parentElement!.getBoundingClientRect();
    const column = (grid.current!.clientWidth + GAP) / 12;
    const move = (e: PointerEvent) => {
      const wide = closest(WIDTHS, (e.clientX - card.left + GAP) / column);
      const tall = closest(HEIGHTS, (e.clientY - card.top + GAP) / (ROW + GAP));
      if (wide !== chart.wide || tall !== chart.tall) { chart = { ...chart, wide, tall }; change(chart.id, { wide, tall }); }
    };
    const stop = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", stop); window.removeEventListener("pointercancel", stop); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  function picture({ kind, keys }: BoardChart) {
    switch (kind) {
      case "map": return <MarketMap {...shared} xKey={keys[0]} yKey={keys[1]} sizeKey="marketCap" tintKey="return1y" small />;
      case "spread": return <Spread {...shared} metricKey={keys[0]} />;
      case "top": return <TopCompanies {...shared} metricKey={keys[0]} />;
      case "industries": return <Industries {...shared} companies={inRanges} metricKey={keys[0]} />;
      case "heat": return <Heatmap {...shared} tintKey={keys[0]} />;
      case "book": return <BookYears {...shared} />;
      case "own": return <OwnPicture {...shared} own={keys[0] as Own} />;
      case "lines": return <Lines {...shared} keys={lineKeys} />;
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="sm" disabled={boardIsFull(charts)}><PlusIcon />Add chart</Button>} />
          <DropdownMenuContent className="w-72">
            {(Object.keys(CHARTS) as ChartKind[]).map((kind) => (
              <DropdownMenuItem key={kind} onClick={() => onChange([...charts, { id: crypto.randomUUID(), kind, ...FIRST[kind] }])}>
                <span>{CHARTS[kind].label}<span className="block text-xs text-muted-foreground">{CHARTS[kind].about}</span></span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button size="sm" variant="ghost" onClick={() => onChange(readBoard(starter)!)}><RotateCcwIcon />Start again</Button>
        <p className="text-xs text-muted-foreground">Drag a chart by its handle to move it, or by its corner to resize it. Your board is kept in this browser.</p>
      </div>
      {charts.length === 0 && <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Your board is empty. Add a chart to begin.</p>}
      <div ref={grid} className="grid grid-cols-1 gap-3 lg:grid-flow-dense lg:grid-cols-12" style={{ gridAutoRows: `minmax(${ROW}px, auto)` }}>
        {charts.map((chart, i) => (
          <section
            key={chart.id}
            aria-label={CHARTS[chart.kind].label}
            onDragOver={(e) => { if (held) { e.preventDefault(); setOver(chart.id); } }}
            onDrop={(e) => { e.preventDefault(); if (held) moveTo(held, i); setHeld(null); setOver(null); }}
            className={cn("group relative flex flex-col rounded-xl border bg-card p-3 transition-shadow lg:[grid-column:span_var(--wide)]", held === chart.id && "opacity-40", over === chart.id && held !== chart.id && "ring-2 ring-chart-1")}
            style={{ "--wide": chart.wide, gridRow: `span ${chart.tall}`, height: chart.tall * ROW + (chart.tall - 1) * GAP } as React.CSSProperties}
          >
            <header className="mb-2 flex items-center gap-1.5">
              <span draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", chart.id); setHeld(chart.id); }} onDragEnd={() => { setHeld(null); setOver(null); }} className="cursor-grab text-muted-foreground active:cursor-grabbing" title="Drag to move" aria-hidden>
                <GripVerticalIcon className="size-4" />
              </span>
              <h3 className="shrink-0 text-xs font-medium">{CHARTS[chart.kind].label}</h3>
              <div className="flex min-w-0 flex-1 gap-2 overflow-hidden">
                {chart.kind === "own" && <select aria-label="Which picture" value={chart.keys[0]} onChange={(e) => change(chart.id, { keys: [e.target.value] })} className="h-7 rounded-md border border-input bg-background px-1.5 text-xs">{Object.entries(OWN).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}</select>}
                {CHARTS[chart.kind].metrics.map((label, n) => <MetricSelect key={label} label={CHARTS[chart.kind].metrics.length > 1 ? label : ""} value={chart.keys[n]} onChange={(key) => change(chart.id, { keys: chart.keys.map((k, m) => (m === n ? key : k)) })} />)}
              </div>
              <div className="flex shrink-0 opacity-60 group-hover:opacity-100 focus-within:opacity-100">
                <Button size="icon" variant="ghost" className="size-6" disabled={i === 0} aria-label="Move earlier" onClick={() => moveTo(chart.id, i - 1)}><ChevronLeftIcon className="size-3.5" /></Button>
                <Button size="icon" variant="ghost" className="size-6" disabled={i === charts.length - 1} aria-label="Move later" onClick={() => moveTo(chart.id, i + 1)}><ChevronRightIcon className="size-3.5" /></Button>
                <Button size="icon" variant="ghost" className="size-6" aria-label="Remove chart" onClick={() => onChange(charts.filter((c) => c.id !== chart.id))}><XIcon className="size-3.5" /></Button>
              </div>
            </header>
            <div className="min-h-0 flex-1">{picture(chart)}</div>
            <button
              type="button"
              aria-label="Resize with the arrow keys"
              className="absolute right-0.5 bottom-0.5 hidden size-4 cursor-nwse-resize touch-none rounded-br-lg border-r-2 border-b-2 border-muted-foreground/40 hover:border-chart-1 focus-visible:border-chart-1 focus-visible:outline-none lg:block"
              onPointerDown={(e) => resize(e, chart)}
              onKeyDown={(e) => {
                const by = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
                if (!by) return;
                e.preventDefault();
                change(chart.id, { wide: next(WIDTHS, chart.wide, by[0]), tall: next(HEIGHTS, chart.tall, by[1]) });
              }}
            />
          </section>
        ))}
      </div>
    </div>
  );
}
