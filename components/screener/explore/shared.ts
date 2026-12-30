"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { toChartValue, type PeerColumnDef } from "@/lib/peer-columns";
import type { Explored, Picked } from "@/lib/screener/explore";
import { scaleOf } from "@/lib/screener/shapes";

/** What every picture is given. All of them show the same companies and the same choice. */
export interface ChartProps {
  /** Everyone who passes the conditions now. */
  companies: Explored[];
  /** Those also inside what was picked in the charts; null when nothing is picked. */
  chosen: Set<string> | null;
  picked: Picked;
  onPick: (next: Picked) => void;
  open: string | null;
  onOpen: (symbol: string | null) => void;
}

export const figure = (company: Explored, column: PeerColumnDef): number | null => toChartValue(column, company[column.key] as number | undefined);
export const figures = (companies: Explored[], column: PeerColumnDef): number[] => companies.flatMap((c) => { const v = figure(c, column); return v === null ? [] : [v]; });

export const withRange = (picked: Picked, key: string, range: [number, number] | null): Picked => {
  const ranges = { ...picked.ranges };
  if (range) ranges[key] = range; else delete ranges[key];
  return { ...picked, ranges };
};
export const toggled = (picked: Picked, industry: string): Picked => ({
  ...picked,
  industries: picked.industries.includes(industry) ? picked.industries.filter((i) => i !== industry) : [...picked.industries, industry],
});

/* ---- Colour: one hue for more and less, two hues with grey between for above and below zero ---- */

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const RAMPS = {
  light: { more: ["#b6d5f8", "#519ced", "#0f4a96"], around: ["#b3262b", "#e9908f", "#d9d9d9", "#84b9f3", "#1b64be"], none: "#c9c9c9" },
  dark: { more: ["#123a6d", "#2370cd", "#b6d5f8"], around: ["#f0605f", "#8f3b3c", "#4a4a4a", "#2563a8", "#6aabf1"], none: "#3a3a3a" },
};
function along(stops: string[], at: number): string {
  const spot = Math.min(1, Math.max(0, at)) * (stops.length - 1);
  const from = Math.min(stops.length - 2, Math.floor(spot));
  const [a, b] = [rgb(stops[from]), rgb(stops[from + 1])];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * (spot - from))).join(",")})`;
}
export interface Tint { of: (value: number | null) => string; stops: string[]; low: number; high: number }

/** `lowIsBlue` turns above and below round, for a metric where less is the better side. */
export function tintOf(values: number[], dark: boolean, lowIsBlue = false): Tint {
  const ramp = RAMPS[dark ? "dark" : "light"];
  const around = lowIsBlue ? [...ramp.around].reverse() : ramp.around;
  const scale = scaleOf(values);
  if (scale.low < 0) {
    // Grey is zero, and each side runs to its own end, or one far winner would leave every loss grey.
    const high = Math.max(scale.high, 0);
    return { of: (v) => (v === null ? ramp.none : along(around, v < 0 ? 0.5 - v / scale.low / 2 : 0.5 + (high ? v / high / 2 : 0))), stops: around, low: scale.low, high };
  }
  return { of: (v) => (v === null ? ramp.none : along(ramp.more, scale.place(v))), stops: ramp.more, low: scale.low, high: scale.high };
}

export const useDark = () => useTheme().resolvedTheme !== "light";

/* ---- Drawing ---- */

export interface Ink { text: string; soft: string; line: string; card: string; accent: string }
export type Draw = (ctx: CanvasRenderingContext2D, width: number, height: number, ink: Ink) => void;

/** A canvas as large as its place, sharp on every screen, drawn again when `draw` or the theme changes. */
export function useCanvas(draw: Draw) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const dark = useDark();

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const watch = new ResizeObserver(([entry]) => setSize({ width: Math.round(entry.contentRect.width), height: Math.round(entry.contentRect.height) }));
    watch.observe(canvas);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !size.width || !size.height) return;
    const sharp = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== size.width * sharp || canvas.height !== size.height * sharp) {
      canvas.width = size.width * sharp;
      canvas.height = size.height * sharp;
    }
    const css = getComputedStyle(canvas);
    const token = (name: string) => css.getPropertyValue(name).trim();
    ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.font = `11px ${css.fontFamily}`;
    draw(ctx, size.width, size.height, { text: token("--foreground"), soft: token("--muted-foreground"), line: token("--border"), card: token("--card"), accent: token("--chart-1") });
  }, [draw, size, dark]);

  return { ref, ...size };
}

/** Where the pointer is inside an element. */
export function spotOf(event: React.PointerEvent): { x: number; y: number } {
  const box = event.currentTarget.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
}

/** Cut to fit, with an ellipsis. */
export function fitted(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let keep = text.length;
  while (keep > 0 && ctx.measureText(`${text.slice(0, keep)}…`).width > width) keep--;
  return keep > 1 ? `${text.slice(0, keep)}…` : "";
}
