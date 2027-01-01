"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMotionAllowed } from "@/components/sentiment/use-motion";
import { formatChartValue, getPeerColumn } from "@/lib/peer-columns";
import type { Explored } from "@/lib/screener/explore";
import { scaleOf } from "@/lib/screener/shapes";
import { Tip, TintLegend } from "./parts";
import { figure, figures, spotOf, tintOf, useCanvas, useDark, withRange, type ChartProps, type Draw } from "./shared";

const EDGE = { left: 72, right: 26, top: 22, bottom: 44 };
/** Room between the outermost bubbles and the figures beside them. */
const ROOM = 14;
const REACH = 24;
const MOVE_MS = 550;
/** Names are written beside this many of the largest. */
const NAMED = 12;

interface Bubble { company: Explored; x: number; y: number; r: number; color: string }

export function MarketMap({ companies, ghosts = [], chosen, picked, onPick, open, onOpen, xKey, yKey, sizeKey, tintKey }: ChartProps & {
  /** Companies a slider is just leaving out: seen as rings while it moves. */
  ghosts?: Explored[];
  xKey: string; yKey: string; sizeKey: string; tintKey: string;
}) {
  const dark = useDark();
  const motion = useMotionAllowed();
  const [xc, yc, sc, tc] = [xKey, yKey, sizeKey, tintKey].map((k) => getPeerColumn(k)!);
  const [hover, setHover] = useState<Bubble | null>(null);
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [step, setStep] = useState(1);
  const from = useRef(new Map<string, { x: number; y: number }>());
  const now = useRef(new Map<string, { x: number; y: number }>());

  const xs = useMemo(() => scaleOf(figures(companies, xc)), [companies, xc]);
  const ys = useMemo(() => scaleOf(figures(companies, yc)), [companies, yc]);
  const tint = useMemo(() => tintOf(figures(companies, tc), dark), [companies, tc, dark]);
  /** As parts of the plot, so a new window size needs no new sums. Largest first, so small ones lie on top. */
  const bubbles = useMemo(() => {
    const most = Math.max(1e-9, ...figures(companies, sc));
    const crowd = companies.length > 600 ? 26 : companies.length > 150 ? 34 : 44;
    const make = (list: Explored[]) => list.flatMap((company): Bubble[] => {
      const [x, y] = [figure(company, xc), figure(company, yc)];
      return x === null || y === null ? [] : [{ company, x: xs.place(x), y: ys.place(y), r: 3.5 + crowd * Math.sqrt(Math.max(0, figure(company, sc) ?? 0) / most), color: tint.of(figure(company, tc)) }];
    });
    return { all: make(companies).sort((a, b) => b.r - a.r), ghosts: make(ghosts.filter((c) => [[xc, xs], [yc, ys]].every(([column, scale]) => { const v = figure(c, column as typeof xc); return v !== null && v >= (scale as typeof xs).low && v <= (scale as typeof xs).high; }))) };
  }, [companies, ghosts, xc, yc, sc, tc, xs, ys, tint]);

  // Bubbles travel to their new places, so the eye can follow a company from one question to the next.
  useEffect(() => {
    if (!motion) return;
    from.current = new Map(now.current);
    const began = performance.now();
    let frame = requestAnimationFrame(function move(at) {
      const t = Math.min(1, (at - began) / MOVE_MS);
      setStep(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(move);
    });
    return () => cancelAnimationFrame(frame);
  }, [xKey, yKey, motion]);

  const draw = useCallback<Draw>((ctx, width, height, ink) => {
    const [w, h] = [width - EDGE.left - EDGE.right, height - EDGE.top - EDGE.bottom];
    ctx.strokeStyle = ink.line;
    ctx.fillStyle = ink.soft;
    ctx.lineWidth = 1;
    ctx.textAlign = "center";
    for (const tick of xs.ticks) {
      const x = EDGE.left + xs.place(tick) * w;
      ctx.beginPath(); ctx.moveTo(x, EDGE.top - ROOM); ctx.lineTo(x, EDGE.top + h + ROOM); ctx.stroke();
    }
    for (const tick of ys.ticks) {
      const y = EDGE.top + (1 - ys.place(tick)) * h;
      ctx.beginPath(); ctx.moveTo(EDGE.left - ROOM, y); ctx.lineTo(EDGE.left + w + ROOM, y); ctx.stroke();
    }
    const at = (b: Bubble) => {
      const old = step < 1 ? from.current.get(b.company.symbol) : undefined;
      const spot = old ? { x: old.x + (b.x - old.x) * step, y: old.y + (b.y - old.y) * step } : b;
      now.current.set(b.company.symbol, { x: spot.x, y: spot.y });
      return [EDGE.left + spot.x * w, EDGE.top + (1 - spot.y) * h] as const;
    };
    for (const b of bubbles.ghosts) {
      ctx.globalAlpha = 0.5;
      ctx.beginPath(); ctx.arc(EDGE.left + b.x * w, EDGE.top + (1 - b.y) * h, b.r, 0, 7); ctx.strokeStyle = ink.soft; ctx.stroke();
    }
    for (const b of bubbles.all) {
      const [x, y] = at(b);
      const inside = !chosen || chosen.has(b.company.symbol);
      ctx.globalAlpha = inside ? 0.88 : 0.1;
      ctx.beginPath(); ctx.arc(x, y, b.r, 0, 7);
      ctx.fillStyle = b.color; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = ink.card; ctx.stroke();
      if (b.company.symbol === open) { ctx.globalAlpha = 1; ctx.lineWidth = 2.5; ctx.strokeStyle = ink.text; ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
    // The figures come after the bubbles, so a large one at the edge cannot hide them.
    const write = (text: string, x: number, y: number) => { ctx.lineWidth = 3; ctx.strokeStyle = ink.card; ctx.strokeText(text, x, y); ctx.fillText(text, x, y); };
    ctx.fillStyle = ink.soft;
    ctx.textAlign = "center";
    for (const tick of xs.ticks) write(formatChartValue(xc, tick), EDGE.left + xs.place(tick) * w, height - 18);
    write(`${xc.label} →`, EDGE.left + w / 2, height - 4);
    ctx.textAlign = "right";
    for (const tick of ys.ticks) write(formatChartValue(yc, tick), EDGE.left - ROOM - 5, EDGE.top + (1 - ys.place(tick)) * h + 4);
    ctx.textAlign = "left";
    write(`↑ ${yc.label}`, 2, 11);
    ctx.fillStyle = ink.text;
    const taken: [number, number, number][] = [];
    for (const b of bubbles.all.filter((c) => !chosen || chosen.has(c.company.symbol)).slice(0, NAMED)) {
      const [x, y] = at(b);
      const wide = ctx.measureText(b.company.symbol).width;
      const left = x + b.r + 4 + wide > width ? x - b.r - 4 - wide : x + b.r + 4;
      if (taken.some(([a, c, d]) => Math.abs(c - y) < 13 && left < a + d + 4 && a < left + wide + 4)) continue;
      taken.push([left, y, wide]);
      write(b.company.symbol, left, y + 4);
    }
    if (box) {
      const [x, y, bw, bh] = [Math.min(box.x0, box.x1), Math.min(box.y0, box.y1), Math.abs(box.x1 - box.x0), Math.abs(box.y1 - box.y0)];
      ctx.globalAlpha = 0.14; ctx.fillStyle = ink.accent; ctx.fillRect(x, y, bw, bh);
      ctx.globalAlpha = 1; ctx.lineWidth = 1.5; ctx.strokeStyle = ink.accent; ctx.strokeRect(x, y, bw, bh);
    }
  }, [bubbles, chosen, open, box, step, xs, ys, xc, yc]);
  const { ref, width, height } = useCanvas(draw);

  const placeOf = (b: Bubble) => ({ x: EDGE.left + b.x * (width - EDGE.left - EDGE.right), y: EDGE.top + (1 - b.y) * (height - EDGE.top - EDGE.bottom) });
  function nearest(spot: { x: number; y: number }): Bubble | null {
    let best: Bubble | null = null;
    let least = REACH;
    for (const b of bubbles.all) {
      if (chosen && !chosen.has(b.company.symbol)) continue;
      const p = placeOf(b);
      const away = Math.hypot(p.x - spot.x, p.y - spot.y);
      // Inside a large bubble counts as on it, but a small one lying there wins.
      const score = away <= b.r ? Math.min(away, REACH - 1) : away - b.r;
      if (score < least) { least = score; best = b; }
    }
    return best;
  }
  function finish() {
    if (!box) return;
    setBox(null);
    if (Math.abs(box.x1 - box.x0) < 6 && Math.abs(box.y1 - box.y0) < 6) return onOpen(nearest({ x: box.x0, y: box.y0 })?.company.symbol ?? null);
    const across = (x: number) => (x - EDGE.left) / (width - EDGE.left - EDGE.right);
    const up = (y: number) => 1 - (y - EDGE.top) / (height - EDGE.top - EDGE.bottom);
    const [x0, x1] = [across(box.x0), across(box.x1)].sort((a, b) => a - b);
    const [y0, y1] = [up(box.y0), up(box.y1)].sort((a, b) => a - b);
    // The edge of the plot holds everyone beyond it.
    const range = (scale: typeof xs, a: number, b: number): [number, number] => [a <= 0.005 ? -1e15 : scale.value(a), b >= 0.995 ? 1e15 : scale.value(b)];
    onPick(withRange(withRange(picked, xKey, range(xs, x0, x1)), yKey, range(ys, y0, y1)));
  }

  const tip = hover && placeOf(hover);
  const missing = companies.length - bubbles.all.length;
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="relative min-h-0 flex-1">
        <canvas
          ref={ref}
          role="img"
          aria-label={`${bubbles.all.length} companies by ${xc.label} and ${yc.label}. The table below holds the same companies.`}
          className="absolute inset-0 h-full w-full cursor-crosshair touch-pan-y select-none"
          onPointerDown={(e) => { const s = spotOf(e); if (e.pointerType === "mouse") e.currentTarget.setPointerCapture(e.pointerId); setHover(null); setBox({ x0: s.x, y0: s.y, x1: s.x, y1: s.y }); }}
          onPointerMove={(e) => { const s = spotOf(e); if (box) setBox({ ...box, x1: s.x, y1: s.y }); else setHover(nearest(s)); }}
          onPointerUp={finish}
          onPointerCancel={() => setBox(null)}
          onPointerLeave={() => setHover(null)}
        />
        {hover && tip && <Tip company={hover.company} columns={[xc, yc, sc, tc]} {...tip} width={width} />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TintLegend tint={tint} column={tc} />
        <p className="text-[11px] text-muted-foreground">
          Drag a box to keep a group.{missing > 0 && ` ${missing} not shown: no figure for one of the two.`}
        </p>
      </div>
    </div>
  );
}
