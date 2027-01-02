"use client";

import { useCallback, useMemo, useState } from "react";
import { formatChartValue, getPeerColumn } from "@/lib/peer-columns";
import type { Explored } from "@/lib/screener/explore";
import { scaleOf } from "@/lib/screener/shapes";
import { Tip } from "./parts";
import { figure, figures, fitted, spotOf, tintOf, useCanvas, useDark, withRange, type ChartProps, type Draw } from "./shared";

const TOP = 34;
const BOTTOM = 22;
const SIDE = 46;

/** One line per company through six metrics. Dragging along a metric keeps the lines that pass there. */
export function Lines({ keys, companies, chosen, picked, onPick, open, onOpen }: ChartProps & { keys: string[] }) {
  const dark = useDark();
  const [hover, setHover] = useState<{ company: Explored; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ axis: number; from: number; to: number } | null>(null);
  const axes = useMemo(() => keys.map((key) => { const column = getPeerColumn(key)!; return { key, column, scale: scaleOf(figures(companies, column)) }; }), [keys, companies]);
  const lines = useMemo(() => {
    const tint = tintOf(figures(companies, axes[0].column), dark);
    return companies.map((company) => ({ company, color: tint.of(figure(company, axes[0].column)), at: axes.map((a) => { const v = figure(company, a.column); return v === null ? null : a.scale.place(v); }) }));
  }, [companies, axes, dark]);

  const draw = useCallback<Draw>((ctx, width, height, ink) => {
    const x = (i: number) => SIDE + (i * (width - 2 * SIDE)) / (axes.length - 1);
    const y = (p: number) => TOP + (1 - p) * (height - TOP - BOTTOM);
    const line = (at: (number | null)[]) => {
      ctx.beginPath();
      // A gap where a company has no figure, not a line through it.
      at.forEach((p, i) => { if (p !== null) ctx[i && at[i - 1] !== null ? "lineTo" : "moveTo"](x(i), y(p)); });
      ctx.stroke();
    };
    ctx.lineWidth = 1.2;
    const many = lines.length > 300 ? 0.22 : lines.length > 80 ? 0.4 : 0.7;
    for (const l of lines) {
      ctx.globalAlpha = !chosen ? many : chosen.has(l.company.symbol) ? Math.max(0.6, many) : 0.08;
      ctx.strokeStyle = l.color;
      line(l.at);
    }
    ctx.globalAlpha = 1;
    for (const symbol of [open, hover?.company.symbol]) {
      const l = lines.find((c) => c.company.symbol === symbol);
      if (l) { ctx.lineWidth = 2.5; ctx.strokeStyle = ink.text; line(l.at); }
    }
    ctx.textAlign = "center";
    axes.forEach(({ key, column, scale }, i) => {
      ctx.lineWidth = 1; ctx.strokeStyle = ink.soft;
      ctx.beginPath(); ctx.moveTo(x(i), y(1)); ctx.lineTo(x(i), y(0)); ctx.stroke();
      ctx.fillStyle = ink.text;
      ctx.fillText(fitted(ctx, column.label, (width - 2 * SIDE) / (axes.length - 1) - 8), x(i), 11);
      ctx.fillStyle = ink.soft;
      ctx.fillText(formatChartValue(column, scale.high), x(i), 25);
      ctx.fillText(formatChartValue(column, scale.low), x(i), height - 6);
      const range = drag?.axis === i ? [drag.from, drag.to].sort((a, b) => a - b) : picked.ranges[key]?.map(scale.place);
      if (range) { ctx.globalAlpha = 0.45; ctx.fillStyle = ink.accent; ctx.fillRect(x(i) - 6, y(range[1]), 12, Math.max(2, y(range[0]) - y(range[1]))); ctx.globalAlpha = 1; }
    });
  }, [axes, lines, chosen, open, hover, drag, picked.ranges]);
  const { ref, width, height } = useCanvas(draw);

  const step = (width - 2 * SIDE) / (axes.length - 1);
  const up = (y: number) => Math.min(1, Math.max(0, 1 - (y - TOP) / (height - TOP - BOTTOM)));
  function nearest({ x, y }: { x: number; y: number }): Explored | null {
    const i = Math.min(axes.length - 2, Math.max(0, Math.floor((x - SIDE) / step)));
    const part = (x - SIDE) / step - i;
    let [best, least]: [Explored | null, number] = [null, 14];
    for (const l of lines) {
      const [a, b] = [l.at[i], l.at[i + 1]];
      if (a === null || b === null) continue;
      const away = Math.abs(a + (b - a) * part - up(y)) * (height - TOP - BOTTOM);
      if (away >= 14) continue;
      // Those outside the pick can still be pointed at, but a picked one nearby is meant first.
      const rank = chosen && !chosen.has(l.company.symbol) ? Math.min(away + 6, 13.9) : away;
      if (rank < least) [best, least] = [l.company, rank];
    }
    return best;
  }
  function finish() {
    if (!drag) return;
    const { key, scale } = axes[drag.axis];
    const [low, high] = [drag.from, drag.to].sort((a, b) => a - b);
    setDrag(null);
    onPick(withRange(picked, key, high - low < 0.02 ? null : [low <= 0.005 ? -1e15 : scale.value(low), high >= 0.995 ? 1e15 : scale.value(high)]));
  }
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="relative min-h-0 flex-1">
        <canvas
          ref={ref}
          role="img"
          aria-label={`${companies.length} companies as lines across ${axes.map((a) => a.column.label).join(", ")}`}
          className="absolute inset-0 h-full w-full cursor-pointer touch-pan-y"
          onPointerDown={(e) => {
            const s = spotOf(e);
            const axis = Math.round((s.x - SIDE) / step);
            if (Math.abs(SIDE + axis * step - s.x) > 14) return onOpen(nearest(s)?.symbol ?? null);
            e.currentTarget.setPointerCapture(e.pointerId);
            setHover(null);
            setDrag({ axis, from: up(s.y), to: up(s.y) });
          }}
          onPointerMove={(e) => { const s = spotOf(e); if (drag) return setDrag({ ...drag, to: up(s.y) }); const company = nearest(s); setHover(company && { company, ...s }); }}
          onPointerUp={finish}
          onPointerCancel={() => setDrag(null)}
          onPointerLeave={() => setHover(null)}
        />
        {hover && <Tip company={hover.company} columns={axes.map((a) => a.column)} x={hover.x} y={hover.y} width={width} />}
      </div>
      <p className="text-[11px] text-muted-foreground">Drag up or down on a metric to keep the companies that pass there. A click on the metric clears it. Bluer lines have a higher {axes[0].column.label}.</p>
    </div>
  );
}
