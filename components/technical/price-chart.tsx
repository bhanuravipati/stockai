"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Chart, OverlayEvent } from "klinecharts";
import { toast } from "sonner";
import {
  BrushIcon, CameraIcon, EraserIcon, Maximize2Icon, MinusIcon, Minimize2Icon, MousePointer2Icon, MoveUpRightIcon, PlusIcon, RulerIcon, SlashIcon, SquareIcon, StickyNoteIcon, Trash2Icon, Undo2Icon, type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR, formatPercent } from "@/lib/format";
import { gainLossText } from "@/lib/colors";
import { mondayKey, monthKey, resample } from "@/lib/picks/technicals";
import type { Level, SignalNow } from "@/lib/technical/analyse";
import { readDrawings, saveDrawings, type Drawing } from "@/lib/technical/drawings";
import type { Bar, Rule } from "@/lib/technical/rules";
import { cn } from "@/lib/utils";
import { addParts, frame, shares, stamp, stylesFrom, toData, tokens, type LevelMark, type Library } from "./chart-parts";

export type Span = "day" | "week" | "month";
const SPANS: { id: Span; label: string }[] = [{ id: "day", label: "Day" }, { id: "week", label: "Week" }, { id: "month", label: "Month" }];
const RANGES = [{ label: "6M", months: 6 }, { label: "1Y", months: 12 }, { label: "3Y", months: 36 }, { label: "All", months: 999 }];
type Extra = "averages" | "bands" | "levels" | "volume" | "rsi" | "macd";
const EXTRAS: { id: Extra; label: string; title: string }[] = [
  { id: "averages", label: "Averages", title: "The average price of the last 50 and 200 candles" },
  { id: "bands", label: "Bollinger", title: "How far the price usually strays from its 20-candle average" },
  { id: "levels", label: "Support & resistance", title: "Prices where it turned at least twice in the last year" },
  { id: "volume", label: "Volume", title: "Shares traded, with their 50-candle average" },
  { id: "rsi", label: "RSI", title: "Momentum from 0 to 100" },
  { id: "macd", label: "MACD", title: "The gap between a quick and a slow average" },
];

const Channel: LucideIcon = Object.assign(((props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" {...(props as object)}><path d="M3 15 17 4M7 20 21 9" /></svg>
)) as LucideIcon, { displayName: "Channel" });
const Fibonacci: LucideIcon = Object.assign(((props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" {...(props as object)}><path d="M3 4h18M3 10h18M3 15h18M3 20h18" /></svg>
)) as LucideIcon, { displayName: "Fibonacci" });

const TOOLS: { name: string; label: string; hint: string; icon: LucideIcon }[] = [
  { name: "nbMeasure", label: "Measure", hint: "Click two points: price, percent, days and volume between them", icon: RulerIcon },
  { name: "segment", label: "Trend line", hint: "Click two points", icon: SlashIcon },
  { name: "rayLine", label: "Ray", hint: "Click two points; the line goes on from the second", icon: MoveUpRightIcon },
  { name: "priceLine", label: "Price level", hint: "Click a price", icon: MinusIcon },
  { name: "priceChannelLine", label: "Channel", hint: "Click two points for the line, a third for the width", icon: Channel },
  { name: "fibonacciLine", label: "Fibonacci", hint: "Click the start and the end of a move", icon: Fibonacci },
  { name: "nbBox", label: "Box", hint: "Click two corners", icon: SquareIcon },
  { name: "brush", label: "Brush", hint: "Press and draw", icon: BrushIcon },
  { name: "nbNote", label: "Note", hint: "Click where the note belongs", icon: StickyNoteIcon },
];
const MINE = "mine";

/** The theme as the page wears it. `useTheme` tells of a change before the new colours are there to be read. */
function watchTheme(changed: () => void) {
  const watch = new MutationObserver(changed);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => watch.disconnect();
}

export interface Picked { rule: Rule; now: SignalNow }

export function PriceChart({ symbol, bars, span, onSpan, support, resistance, picked }: {
  symbol: string; bars: Bar[]; span: Span; onSpan: (span: Span) => void; support: Level[]; resistance: Level[]; picked: Picked | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [chart, setChart] = useState<Chart | null>(null);
  const [failed, setFailed] = useState(false);
  const [candles, setCandles] = useState(true);
  const [extras, setExtras] = useState<Extra[]>(["averages", "levels", "volume"]);
  const [tool, setTool] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [note, setNote] = useState<{ id: string; text: string } | null>(null);
  const [count, setCount] = useState(0);
  const [full, setFull] = useState(false);
  const [under, setUnder] = useState<number | null>(null);
  const theme = useSyncExternalStore(watchTheme, () => document.documentElement.className, () => "");

  const shown = useMemo(() => (span === "day" ? bars : resample(bars, span === "week" ? mondayKey : monthKey)), [bars, span]);
  const data = useMemo(() => toData(shown), [shown]);

  /* ---- The chart itself ---- */
  useEffect(() => {
    const place = box.current;
    if (!place) return;
    let made: { library: Library; chart: Chart } | null = null;
    let gone = false;
    import("klinecharts").then((library) => {
      if (gone) return;
      addParts(library);
      const next = library.init(place, { timezone: "Asia/Kolkata", locale: "en-US", thousandsSeparator: { format: (v) => (Number.isFinite(Number(v)) ? Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 }) : String(v)) }, formatter: {
        formatBigNumber: (v) => shares(Number(v)),
        // A candle is a whole day or more, so a time of day would mean nothing.
        formatDate: ({ dateTimeFormat, timestamp, template }) => library.utils.formatDate(dateTimeFormat, timestamp, template.replace(" HH:mm", "")),
      }, layout: { barSpaceLimit: { min: 0.4, max: 60 } } });
      if (!next) return setFailed(true);
      made = { library, chart: next };
      // It tells where the pointer is, not on which candle.
      next.subscribeAction("onCrosshairChange", (cross) => {
        const x = (cross as { x?: number } | null)?.x;
        const [at] = x === undefined ? [] : (next.convertFromPixel([{ x }], { paneId: "candle_pane" }) as { dataIndex?: number }[]);
        setUnder(at?.dataIndex !== undefined ? Math.max(0, at.dataIndex) : null);
      });
      setChart(next);
    }, () => setFailed(true));
    const watch = new ResizeObserver(() => made?.chart.resize());
    watch.observe(place);
    // The plain wheel scrolls the page; pinch, or Ctrl and wheel, zooms. In full screen there is no page to scroll.
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !place.closest("[data-full=true]") && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) e.stopPropagation(); };
    const left = () => setUnder(null);
    place.addEventListener("wheel", wheel, { capture: true });
    place.addEventListener("pointerleave", left);
    return () => { gone = true; watch.disconnect(); place.removeEventListener("wheel", wheel, { capture: true }); place.removeEventListener("pointerleave", left); if (made) made.library.dispose(place); setChart(null); };
  }, []);

  useEffect(() => { if (chart && box.current) chart.setStyles(stylesFrom(tokens(box.current), candles)); }, [chart, candles, theme]);

  /* ---- Drawings ---- */
  const keep = useCallback((on: Chart) => {
    const drawn = on.getOverlays({ groupId: MINE }).filter((o) => o.currentStep === -1);
    setCount(drawn.length);
    const ok = saveDrawings(symbol, drawn.map((o): Drawing => ({
      name: o.name, text: typeof o.extendData === "string" ? o.extendData : undefined,
      points: o.points.flatMap((p) => (p.timestamp !== undefined && p.value !== undefined ? [{ timestamp: p.timestamp, value: p.value }] : [])),
    })).filter((d) => d.points.length > 0));
    if (!ok) toast.error("This browser has no room to keep the drawing.");
  }, [symbol]);
  const draw = useCallback((on: Chart, name: string, done?: Drawing) => on.createOverlay({
    name, groupId: MINE, points: done?.points ?? [], ...(done?.text !== undefined ? { extendData: done.text } : {}),
    // Snaps to a candle's open, high, low or close when close to one.
    mode: name === "brush" || name === "nbNote" ? "normal" : "weak_magnet",
    onDrawEnd: ({ overlay }: OverlayEvent<unknown>) => { setTool(null); if (overlay.name === "nbNote") setNote({ id: overlay.id, text: "" }); queueMicrotask(() => keep(on)); },
    onPressedMoveEnd: () => keep(on),
    onSelected: ({ overlay }: OverlayEvent<unknown>) => setChosen(overlay.id),
    onDeselected: () => setChosen(null),
    onDoubleClick: ({ overlay }: OverlayEvent<unknown>) => { if (overlay.name === "nbNote") setNote({ id: overlay.id, text: String(overlay.extendData ?? "") }); },
  }), [keep]);
  const restore = useCallback((on: Chart, drawings: Drawing[]) => {
    on.removeOverlay({ groupId: MINE });
    for (const d of drawings) draw(on, d.name, d);
    queueMicrotask(() => setCount(drawings.length));
  }, [draw]);

  useEffect(() => {
    if (!chart) return;
    chart.setSymbol({ ticker: symbol, pricePrecision: 2, volumePrecision: 0 });
    chart.setPeriod({ type: span, span: 1 });
    chart.setDataLoader({ getBars: ({ type, callback }) => callback(type === "init" ? data : [], false) });
    restore(chart, readDrawings(symbol));
  }, [chart, symbol, span, data, restore]);

  const range = useCallback((months: number) => {
    if (!chart || !shown.length) return;
    const from = new Date(shown[shown.length - 1].date);
    from.setUTCMonth(from.getUTCMonth() - months);
    const day = from.toISOString().slice(0, 10);
    const first = Math.max(0, months > 900 ? 0 : shown.findIndex((b) => b.date >= day));
    frame(chart, first, shown.length - 1);
  }, [chart, shown]);
  useEffect(() => { range(span === "day" ? 12 : 72); }, [range, span]);

  /* ---- Lines and panes ---- */
  useEffect(() => {
    if (!chart || !box.current) return;
    const token = tokens(box.current);
    const line = (color: string) => ({ color, size: 1, smooth: false });
    const want = (id: Extra, name: string, calcParams: number[], pane: string, height?: number, colors?: string[]) => {
      chart.removeIndicator({ id });
      if (!extras.includes(id)) return;
      chart.createIndicator({ name, id, paneId: pane, calcParams, ...(colors ? { styles: { lines: colors.map(line) } } : {}) }, pane === "candle_pane");
      if (height) chart.setPaneOptions({ id: pane, height, minHeight: 50 });
    };
    want("averages", "MA", [50, 200], "candle_pane");
    want("bands", "BOLL", [20, 2], "candle_pane", undefined, ["--muted-foreground", "--muted-foreground", "--muted-foreground"].map(token));
    want("volume", "VOL", [50], "volume_pane", 90);
    want("rsi", "NB_RSI", [], "rsi_pane", 90);
    want("macd", "NB_MACD", [], "macd_pane", 100);
  }, [chart, extras, theme]);

  useEffect(() => {
    if (!chart || !box.current) return;
    chart.removeOverlay({ groupId: "levels" });
    if (!extras.includes("levels") || !data.length) return;
    const token = tokens(box.current);
    const at = data[data.length - 1].timestamp;
    const all = [...support, ...resistance].map((l) => l.price).sort((a, b) => b - a);
    for (const [list, word, color] of [[support, "Support", token("--gain-text")], [resistance, "Resistance", token("--loss")]] as const)
      for (const l of list) chart.createOverlay({ name: "nbLevel", groupId: "levels", lock: true, points: [{ timestamp: at, value: l.price }], extendData: { color, card: token("--card"), word, price: l.price, all } satisfies LevelMark });
  }, [chart, extras, support, resistance, data, theme]);

  /* ---- The signal picked in the list ---- */
  useEffect(() => {
    if (!chart || !box.current) return;
    chart.removeOverlay({ groupId: "signal" });
    if (!picked || span !== "day" || !picked.now.shape.length) return;
    const { rule, now } = picked;
    const up = rule.side === "up";
    const color = tokens(box.current)(up ? "--gain" : "--loss");
    const place = new Map(bars.map((b, i) => [b.date, i]));
    chart.createOverlay({
      name: "nbSignal", groupId: "signal", lock: true, points: now.shape.map((m) => ({ timestamp: stamp(m.date), value: m.price })),
      extendData: { label: rule.name, color, card: tokens(box.current)("--card"), undo: now.undo, undoText: now.undo === null ? "" : `Undone by a close ${up ? "below" : "above"} ${formatINR(now.undo)}` },
    });
    const earlier = now.before.flatMap(({ date }) => { const b = bars[place.get(date) ?? -1]; return b ? [{ timestamp: stamp(date), value: up ? b.low : b.high }] : []; });
    if (earlier.length) chart.createOverlay({ name: "nbEarlier", groupId: "signal", lock: true, points: earlier, extendData: { color, up } });
    const at = now.shape.map((m) => place.get(m.date) ?? bars.length - 1);
    const end = Math.max(...at, now.on ? bars.length - 1 : 0);
    const start = Math.min(...at);
    frame(chart, Math.max(0, Math.min(start - 30, end - 120)), Math.min(bars.length - 1, end + 25));
  }, [chart, picked, span, bars, data, theme]);

  /* ---- Keys ---- */
  const remove = useCallback(() => { if (chart && chosen) { chart.removeOverlay({ id: chosen }); setChosen(null); keep(chart); } }, [chart, chosen, keep]);
  const stop = useCallback(() => { if (chart) for (const o of chart.getOverlays({ groupId: MINE })) if (o.currentStep !== -1) chart.removeOverlay({ id: o.id }); setTool(null); }, [chart]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      if (e.key === "Escape") { if (tool) stop(); else setFull(false); }
      if ((e.key === "Delete" || e.key === "Backspace") && chosen) { e.preventDefault(); remove(); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [tool, chosen, remove, stop]);

  const start = (name: string) => { if (!chart) return; stop(); if (tool === name) return; setTool(name); draw(chart, name); };
  const clear = () => {
    if (!chart) return;
    const before = readDrawings(symbol);
    restore(chart, []); saveDrawings(symbol, []); setChosen(null);
    toast("Drawings cleared", { action: { label: "Undo", onClick: () => { restore(chart, before); saveDrawings(symbol, before); } } });
  };
  const undo = () => { const last = chart?.getOverlays({ groupId: MINE }).filter((o) => o.currentStep === -1).at(-1); if (chart && last) { chart.removeOverlay({ id: last.id }); keep(chart); } };
  const picture = () => {
    if (!chart || !box.current) return;
    const link = document.createElement("a");
    link.href = chart.getConvertPictureUrl(true, "png", getComputedStyle(document.body).backgroundColor);
    link.download = `${symbol}-chart.png`;
    link.click();
  };
  const endNote = (text: string) => {
    if (!chart || !note) return;
    const words = text.trim();
    if (words) chart.overrideOverlay({ id: note.id, extendData: words }); else chart.removeOverlay({ id: note.id });
    setNote(null); keep(chart);
  };

  const index = under !== null && under < shown.length ? under : shown.length - 1;
  const hint = TOOLS.find((t) => t.name === tool)?.hint;

  return (
    <div data-full={full} className={cn("flex min-w-0 flex-col rounded-xl border bg-card", full && "fixed inset-0 z-50 rounded-none border-0")} style={full ? undefined : { height: 640 + 100 * extras.filter((x) => x === "rsi" || x === "macd").length }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3 py-2">
        <div className="flex gap-0.5" role="group" aria-label="Each candle is a">
          {SPANS.map((s) => <Button key={s.id} size="xs" variant={span === s.id ? "secondary" : "ghost"} aria-pressed={span === s.id} onClick={() => onSpan(s.id)}>{s.label}</Button>)}
        </div>
        <div className="flex gap-0.5" role="group" aria-label="Show the last">
          {RANGES.map((r) => <Button key={r.label} size="xs" variant="ghost" onClick={() => range(r.months)}>{r.label}</Button>)}
        </div>
        <div className="flex flex-wrap gap-0.5" role="group" aria-label="Show on the chart">
          {EXTRAS.map((x) => { const on = extras.includes(x.id); return <Button key={x.id} size="xs" variant={on ? "secondary" : "ghost"} aria-pressed={on} title={x.title} onClick={() => setExtras((now) => (now.includes(x.id) ? now.filter((e) => e !== x.id) : [...now, x.id]))}>{x.label}</Button>; })}
        </div>
        <div className="ml-auto flex gap-0.5">
          <Button size="xs" variant="ghost" onClick={() => setCandles(!candles)}>{candles ? "Line" : "Candles"}</Button>
          <Button size="icon-xs" variant="ghost" aria-label="Zoom out" title="Zoom out" onClick={() => chart?.zoomAtCoordinate(0.75, undefined, 120)}><MinusIcon /></Button>
          <Button size="icon-xs" variant="ghost" aria-label="Zoom in" title="Zoom in. You can also pinch, or hold Ctrl and use the wheel" onClick={() => chart?.zoomAtCoordinate(1.33, undefined, 120)}><PlusIcon /></Button>
          <Button size="icon-xs" variant="ghost" aria-label="Save as a picture" title="Save as a picture" onClick={picture}><CameraIcon /></Button>
          <Button size="icon-xs" variant="ghost" aria-label={full ? "Leave full screen" : "Full screen"} title={full ? "Leave full screen" : "Full screen"} onClick={() => setFull(!full)}>{full ? <Minimize2Icon /> : <Maximize2Icon />}</Button>
        </div>
      </div>

      <Session bars={shown} index={index} span={span} />

      <div className="flex min-h-0 flex-1">
        <div className="flex w-10 shrink-0 flex-col items-center gap-0.5 overflow-y-auto border-r py-1.5" role="toolbar" aria-orientation="vertical" aria-label="Drawing tools">
          <Button size="icon-sm" variant={tool ? "ghost" : "secondary"} aria-label="Pointer" title="Pointer" aria-pressed={!tool} onClick={stop}><MousePointer2Icon /></Button>
          {TOOLS.map((t) => <Button key={t.name} size="icon-sm" variant={tool === t.name ? "secondary" : "ghost"} aria-label={t.label} aria-pressed={tool === t.name} title={`${t.label}. ${t.hint}`} disabled={!chart} onClick={() => start(t.name)}><t.icon /></Button>)}
          <span className="my-1 h-px w-5 bg-border" />
          <Button size="icon-sm" variant="ghost" aria-label="Take back the last drawing" title="Take back the last drawing" disabled={!count} onClick={undo}><Undo2Icon /></Button>
          <Button size="icon-sm" variant="ghost" aria-label="Delete the chosen drawing" title="Delete the chosen drawing" disabled={!chosen} onClick={remove}><EraserIcon /></Button>
          <Button size="icon-sm" variant="ghost" aria-label="Clear all drawings" title="Clear all drawings" disabled={!count} onClick={clear}><Trash2Icon /></Button>
        </div>
        <div className="relative min-w-0 flex-1">
          {/* KLineChart keeps the page from scrolling under it; up and down is given back. */}
          <div ref={box} className="absolute inset-0 overscroll-y-auto! [&_*]:overscroll-y-auto!" role="img" aria-label={`Price chart of ${symbol}, one candle for each ${span}`} />
          {!chart && !failed && <Skeleton className="absolute inset-2" />}
          {failed && <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">The chart could not be loaded. Refresh the page to try again.</p>}
          {hint && <p role="status" className="pointer-events-none absolute top-2 left-1/2 z-10 -translate-x-1/2 rounded-full border bg-popover px-3 py-1 text-xs whitespace-nowrap shadow">{hint}. Escape stops.</p>}
          {picked && span !== "day" && <p role="status" className="absolute top-2 left-1/2 z-10 -translate-x-1/2 rounded-full border bg-popover px-3 py-1 text-xs shadow">Signals are marked on the daily chart. <button type="button" className="underline" onClick={() => onSpan("day")}>Show it</button></p>}
          {note && (
            <form className="absolute top-2 left-1/2 z-20 flex -translate-x-1/2 gap-1 rounded-lg border bg-popover p-1.5 shadow-lg" onSubmit={(e) => { e.preventDefault(); endNote(note.text); }}>
              <input autoFocus maxLength={80} aria-label="Note" placeholder="Your note" value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") endNote(String(chart?.getOverlays({ id: note.id })[0]?.extendData ?? "")); }} className="h-7 w-52 rounded border bg-background px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              <Button size="xs" type="submit">Save</Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

/** One session: its prices, its move, and its volume against the usual. */
function Session({ bars, index, span }: { bars: Bar[]; index: number; span: Span }) {
  const bar = bars[index];
  if (!bar) return null;
  const before = bars[index - 1]?.close;
  const move = before ? (bar.close / before - 1) * 100 : null;
  const past = bars.slice(Math.max(0, index - 50), index).map((b) => b.volume).filter((v) => v > 0);
  const usual = past.length >= 20 ? past.reduce((a, b) => a + b, 0) / past.length : null;
  const date = new Date(bar.date).toLocaleDateString("en-IN", { weekday: span === "day" ? "short" : undefined, day: span === "month" ? undefined : "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return (
    <dl className="flex flex-wrap items-center gap-x-4 gap-y-0.5 border-b px-3 py-1.5 text-xs tabular-nums">
      <div className="font-medium"><dt className="sr-only">Session</dt><dd>{span === "week" ? `Week to ${date}` : date}</dd></div>
      {([["Open", bar.open], ["High", bar.high], ["Low", bar.low], ["Close", bar.close]] as const).map(([name, value]) => <div key={name} className="flex gap-1"><dt className="text-muted-foreground">{name}</dt><dd>{formatINR(value)}</dd></div>)}
      {move !== null && <div><dt className="sr-only">Move</dt><dd className={gainLossText(move)}>{formatPercent(move, { signed: true })}</dd></div>}
      <div className="flex gap-1">
        <dt className="text-muted-foreground">Volume</dt>
        <dd>{bar.volume > 0 ? shares(bar.volume) : "not known"}{usual !== null && bar.volume > 0 && <span className={bar.volume >= 1.5 * usual ? "font-medium" : "text-muted-foreground"}> · {(bar.volume / usual).toFixed(1)}× usual</span>}</dd>
      </div>
    </dl>
  );
}
