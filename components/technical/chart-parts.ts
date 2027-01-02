/** What we add to KLineChart: the measuring scale, the box, a note, the mark of a signal, and RSI and MACD worked out as our signals do. */
import type { Chart, DeepPartial, KLineData, OverlayFigure, Styles } from "klinecharts";
import { formatINR } from "@/lib/format";
import { macdLines, rsiLine } from "@/lib/technical/series";

export type Library = typeof import("klinecharts");
export interface SignalMark { label: string; color: string; card: string; undo: number | null; undoText: string }

/** `all`: the prices of every level on the chart, highest first. */
export interface LevelMark { color: string; card: string; word: string; price: number; all: number[] }

const NARROW = 500;
const FONT = { size: 12, family: "inherit", weight: 500 };
/** Shares in lakh and crore. */
export const shares = (v: number) => (v >= 1e7 ? `${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `${(v / 1e5).toFixed(2)} L` : Math.round(v).toLocaleString("en-IN"));
export const tokens = (from: Element) => { const css = getComputedStyle(from); return (name: string) => css.getPropertyValue(name).trim(); };

let ready = false;
export function addParts(library: Library) {
  if (ready) return;
  ready = true;

  library.registerIndicator<{ rsi?: number }>({
    name: "NB_RSI", shortName: "RSI 14", precision: 0, minValue: 0, maxValue: 100,
    figures: [{ key: "rsi", title: "", type: "line" }],
    calc: (data) => rsiLine(data.map((d) => d.close)).map((v) => (Number.isNaN(v) ? {} : { rsi: v })),
    // Lines at 30 and 70, where "oversold" and "overbought" begin.
    draw: ({ ctx, bounding, yAxis }) => {
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = "#8888";
      for (const at of [30, 70]) { const y = Math.round(yAxis.convertToPixel(at)) + 0.5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(bounding.width, y); ctx.stroke(); }
      ctx.restore();
      return false;
    },
  });
  library.registerIndicator<{ macd: number; signal: number; gap: number }>({
    name: "NB_MACD", shortName: "MACD 12 26 9", precision: 2,
    figures: [
      { key: "gap", title: "", type: "bar", baseValue: 0, styles: ({ data, defaultStyles }) => { const bar = defaultStyles?.bars[0]; return { style: "fill", color: (data.current?.gap ?? 0) >= 0 ? bar?.upColor : bar?.downColor }; } },
      { key: "macd", title: "MACD ", type: "line" }, { key: "signal", title: "Signal ", type: "line" },
    ],
    calc: (data) => { const { macd, signal } = macdLines(data.map((d) => d.close)); return macd.map((m, i) => ({ macd: m, signal: signal[i], gap: m - signal[i] })); },
  });

  library.registerOverlay({
    name: "nbMeasure", totalStep: 3, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
    createPointFigures: ({ chart, overlay, coordinates: [a, b] }) => {
      const [from, to] = overlay.points;
      if (!b || from?.value === undefined || to?.value === undefined) return [];
      const bar = chart.getStyles().candle.bar;
      const up = to.value >= from.value;
      const color = typeof bar === "function" ? "#888888" : up ? bar.upColor : bar.downColor;
      // By time, not by place: a saved drawing knows only its times, and a week holds other places than a day.
      const [first, last] = [from.timestamp ?? 0, to.timestamp ?? 0].sort((p, q) => p - q);
      const inside = chart.getDataList().filter((d) => d.timestamp > first && d.timestamp <= last);
      const days = Math.round(Math.abs((to.timestamp ?? 0) - (from.timestamp ?? 0)) / 86_400_000);
      const sign = up ? "+" : "−";
      const lines = [
        `${sign}${formatINR(Math.abs(to.value - from.value))} (${sign}${Math.abs((to.value / from.value - 1) * 100).toFixed(1)}%)`,
        `${inside.length} candles, ${days} days`,
        `${shares(inside.reduce((t, d) => t + (d.volume ?? 0), 0))} shares traded`,
      ];
      const x = (a.x + b.x) / 2;
      const top = up ? Math.min(a.y, b.y) - 8 - lines.length * 20 : Math.max(a.y, b.y) + 8;
      return [
        { type: "rect", attrs: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }, styles: { style: "stroke_fill", color: `color-mix(in srgb, ${color} 14%, transparent)`, borderColor: color } },
        { type: "line", attrs: { coordinates: [{ x, y: a.y }, { x, y: b.y }] }, styles: { color } },
        ...lines.map((text, i): OverlayFigure => ({ type: "text", ignoreEvent: true, attrs: { x, y: Math.max(2, top) + i * 20, text, align: "center", baseline: "top" }, styles: { ...FONT, style: "fill", color: "#ffffff", backgroundColor: color, borderSize: 0, borderRadius: 3, paddingLeft: 6, paddingRight: 6, paddingTop: 3, paddingBottom: 3 } })),
      ];
    },
  });
  library.registerOverlay({
    name: "nbBox", totalStep: 3, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates: [a, b] }) => (b ? [{ type: "rect", attrs: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }, styles: { style: "stroke_fill" } }] : []),
  });
  library.registerOverlay<string>({
    name: "nbNote", totalStep: 2, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
    createPointFigures: ({ overlay, coordinates: [a] }) => [{ type: "text", attrs: { x: a.x + 8, y: a.y, text: overlay.extendData || "…", align: "left", baseline: "middle" } }],
  });

  /** The points a signal rests on, joined, with its name at the newest and the price that would undo it. */
  library.registerOverlay<SignalMark>({
    name: "nbSignal", totalStep: 2, lock: true,
    createPointFigures: ({ overlay, coordinates, bounding, yAxis }) => {
      const { label, color, card, undo, undoText } = overlay.extendData;
      const last = coordinates[coordinates.length - 1];
      if (!last) return [];
      const figures: OverlayFigure[] = [];
      if (coordinates.length > 1) figures.push({ type: "line", ignoreEvent: true, attrs: { coordinates }, styles: { color, size: 2, style: "solid" } });
      figures.push(...coordinates.map((c): OverlayFigure => ({ type: "circle", ignoreEvent: true, attrs: { x: c.x, y: c.y, r: 5 }, styles: { style: "stroke_fill", color: `color-mix(in srgb, ${color} 35%, transparent)`, borderColor: color, borderSize: 2 } })));
      const tag = (x: number, y: number, text: string, solid: boolean, align: string): OverlayFigure => ({
        type: "text", ignoreEvent: true, attrs: { x, y, text, align, baseline: "middle" },
        styles: { ...FONT, style: solid ? "fill" : "stroke_fill", color: solid ? "#ffffff" : color, backgroundColor: solid ? color : card, borderColor: color, borderSize: solid ? 0 : 1, borderRadius: 4, paddingLeft: 7, paddingRight: 7, paddingTop: 4, paddingBottom: 4 },
      });
      const right = last.x < bounding.width * 0.6;
      figures.push(tag(last.x + (right ? 14 : -14), last.y, label, true, right ? "left" : "right"));
      if (undo !== null && yAxis) {
        const y = yAxis.convertToPixel(undo);
        figures.push({ type: "line", ignoreEvent: true, attrs: { coordinates: [{ x: 0, y }, { x: bounding.width, y }] }, styles: { color, size: 1, style: "dashed", dashedValue: [6, 4] } });
        figures.push(tag(6, y, undoText, false, "left"));
      }
      return figures;
    },
  });
  /** Small arrows where the same signal came before. */
  library.registerOverlay<{ color: string; up: boolean }>({
    name: "nbEarlier", totalStep: 2, lock: true,
    createPointFigures: ({ overlay, coordinates }) => {
      const { color, up } = overlay.extendData;
      return coordinates.map(({ x, y }) => { const [near, far] = up ? [y + 6, y + 15] : [y - 6, y - 15]; return { type: "polygon", ignoreEvent: true, attrs: { coordinates: [{ x, y: near }, { x: x - 5, y: far }, { x: x + 5, y: far }] }, styles: { style: "fill", color } }; });
    },
  });
  library.registerOverlay<LevelMark>({
    name: "nbLevel", totalStep: 2, lock: true,
    createPointFigures: ({ overlay, coordinates: [a], bounding, yAxis }) => {
      const { color, card, word, price, all } = overlay.extendData;
      // Levels close together: each name moves down until it is clear of the one above.
      let y = -Infinity;
      for (const p of all) { y = Math.max(yAxis ? yAxis.convertToPixel(p) : a.y, y + 16); if (p === price) break; }
      const text = bounding.width < NARROW ? formatINR(price) : `${word} ${formatINR(price)}`;
      return [
        { type: "line", ignoreEvent: true, attrs: { coordinates: [{ x: 0, y: a.y }, { x: bounding.width, y: a.y }] }, styles: { color, size: 1, style: "dashed", dashedValue: [2, 3] } },
        { type: "text", ignoreEvent: true, attrs: { x: bounding.width - 2, y, text, align: "right", baseline: "middle" }, styles: { ...FONT, size: 11, style: "fill", color, backgroundColor: card, borderSize: 0, borderRadius: 3, paddingLeft: 4, paddingRight: 4, paddingTop: 2, paddingBottom: 2 } },
      ];
    },
  });
}

export function stylesFrom(token: (name: string) => string, candles: boolean): DeepPartial<Styles> {
  const [text, soft, line, card, accent, up, down] = ["--foreground", "--muted-foreground", "--border", "--popover", "--chart-1", "--gain", "--loss"].map(token);
  const lines = [accent, token("--chart-3"), token("--chart-5")].map((color) => ({ color, size: 1.5, smooth: false }));
  const axis = { axisLine: { color: line }, tickLine: { show: false }, tickText: { color: soft, size: 11, family: "inherit" } };
  const cross = { line: { color: soft }, text: { color: card, backgroundColor: text, borderColor: text, family: "inherit" } };
  const bar = { upColor: up, downColor: down, noChangeColor: soft };
  const legend = { title: { color: soft, size: 11, family: "inherit" }, legend: { color: soft, size: 11, family: "inherit" } };
  return {
    grid: { horizontal: { color: line }, vertical: { show: false } },
    candle: {
      type: candles ? "candle_solid" : "area",
      bar: { ...bar, upBorderColor: up, downBorderColor: down, noChangeBorderColor: soft, upWickColor: up, downWickColor: down, noChangeWickColor: soft },
      area: { lineColor: accent, lineSize: 2, backgroundColor: `color-mix(in srgb, ${accent} 12%, transparent)`, point: { show: false } },
      priceMark: { high: { color: soft, textFamily: "inherit" }, low: { color: soft, textFamily: "inherit" }, last: { ...bar, text: { family: "inherit" } } },
      // The strip above the chart shows the day under the pointer.
      tooltip: { showRule: "none" },
    },
    indicator: { lines, bars: [{ ...bar, upColor: `color-mix(in srgb, ${up} 55%, transparent)`, downColor: `color-mix(in srgb, ${down} 55%, transparent)`, noChangeColor: soft }], lastValueMark: { show: false }, tooltip: legend },
    xAxis: axis, yAxis: axis, separator: { color: line, activeBackgroundColor: line },
    crosshair: { horizontal: cross, vertical: cross },
    overlay: {
      point: { color: accent, borderColor: `color-mix(in srgb, ${accent} 35%, transparent)`, activeColor: accent, activeBorderColor: `color-mix(in srgb, ${accent} 35%, transparent)` },
      line: { color: accent, size: 1.5 }, rect: { color: `color-mix(in srgb, ${accent} 12%, transparent)`, borderColor: accent, borderSize: 1 },
      text: { color: "#ffffff", backgroundColor: accent, borderColor: accent, family: "inherit" },
    },
  };
}

/** Bring bars `from` to `to` into view with room on both sides. */
export function frame(chart: Chart, from: number, to: number) {
  const width = chart.getSize("candle_pane", "main")?.width ?? 600;
  // Room on the right for the names of the levels, so that they do not cover the newest candles.
  const room = width < NARROW ? 70 : 125;
  const space = Math.min(14, Math.max(0.4, (width - room) / (to - from + 1)));
  chart.setBarSpace(space);
  // It puts this bar at the very edge, so it is given one that lies `room` further on.
  chart.scrollToDataIndex(to + room / space);
}
export const stamp = (date: string) => Date.parse(`${date}T00:00:00Z`);
export const toData = (bars: { date: string; open: number; high: number; low: number; close: number; volume: number }[]): KLineData[] => bars.map(({ date, ...b }) => ({ ...b, timestamp: stamp(date) }));
