"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useMotionAllowed } from "@/components/sentiment/use-motion";
import { formatChartValue, getPeerColumn } from "@/lib/peer-columns";
import { cornerText } from "@/lib/screener/corners";
import { afterBox, NOTHING_PICKED, readPicked, writePicked, type Explored, type Picked } from "@/lib/screener/explore";
import { scaleOf } from "@/lib/screener/shapes";
import { around, between, closeness, edgeValue, HOME, isClosest, isHome, isWidest, kept, longAxis, middleOf, moved, reachOf, shownAt, ticksIn, zoomed, type Span, type View } from "@/lib/screener/zoom";
import { cn } from "@/lib/utils";
import { FindCompany, ToolSwitch, ZoomButtons, type Tool } from "./map-tools";
import { Tip, TintLegend } from "./parts";
import { figure, figures, spotOf, tintOf, useCanvas, useDark, type ChartProps, type Draw } from "./shared";

const EDGE = { left: 72, right: 26, top: 22, bottom: 44 };
/** Room between the outermost bubbles and the figures beside them. */
const ROOM = 14;
const REACH = 24;
/** Between two close ones, the picked one is meant; those outside the pick can still be pointed at. */
const OUTSIDE = 6;
/** A second click within this time makes it a double one. */
const TWICE_MS = 280;
const MOVE_MS = 550;
/** Names are written beside this many of the largest. */
const NAMED = 12;
/** And beside more of them when closer, up to this many. */
const MOST_NAMED = 70;
const FLY_MS = 420;
/** The part of each axis around a company that was looked for. */
const FOUND = 0.3;
/** The middle of fewer companies says little. */
const ENOUGH = 8;
/** A press that moves less than this is a click. */
const STILL = 6;

interface Bubble { company: Explored; x: number; y: number; r: number; color: string }
interface Spot { x: number; y: number }

export function MarketMap({ companies, ghosts = [], chosen, picked, onPick, open, onOpen, xKey, yKey, sizeKey, tintKey, zoom = null, onZoom, small = false }: ChartProps & {
  /** Companies a slider is just leaving out: seen as rings while it moves. */
  ghosts?: Explored[];
  xKey: string; yKey: string; sizeKey: string; tintKey: string;
  /** The part shown, as in the page's address. Read once; the map says when it changes. */
  zoom?: string | null;
  onZoom?: (zoom: string | null) => void;
  /** On the board: fewer tools, below the picture. */
  small?: boolean;
}) {
  const dark = useDark();
  const motion = useMotionAllowed();
  const [xc, yc, sc, tc] = [xKey, yKey, sizeKey, tintKey].map((k) => getPeerColumn(k)!);
  const [hover, setHover] = useState<Bubble | null>(null);
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [step, setStep] = useState(1);
  const from = useRef(new Map<string, { x: number; y: number }>());
  const now = useRef(new Map<string, { x: number; y: number }>());

  const xs = useMemo(() => { const v = figures(companies, xc); return longAxis(scaleOf(v), v); }, [companies, xc]);
  const ys = useMemo(() => { const v = figures(companies, yc); return longAxis(scaleOf(v), v); }, [companies, yc]);
  const middles = useMemo(() => { const [a, b] = [figures(companies, xc), figures(companies, yc)]; return Math.min(a.length, b.length) < ENOUGH ? null : { x: middleOf(a)!, y: middleOf(b)! }; }, [companies, xc, yc]);

  /** The part shown, in the metrics' own figures: it stays there when a slider changes who is on the map, and ends with the metrics it was made for. */
  const [part, setWindow] = useState<Picked["ranges"] | null>(() => { const { ranges } = readPicked(zoom); return Object.keys(ranges).length ? ranges : null; });
  const [xw, yw] = [part?.[xKey], part?.[yKey]];
  const view = useMemo<View>(() => (xw && yw ? { x: kept(xs, [xs.place(xw[0]), xs.place(xw[1])]), y: kept(ys, [ys.place(yw[0]), ys.place(yw[1])]) } : HOME), [xs, ys, xw, yw]);
  const home = isHome(view);
  const closest = closeness(view);
  /** Far out, smaller bubbles keep the crowd apart. */
  const shrink = Math.min(1, Math.max(0.35, closest ** 0.4));
  /** Until one is chosen: a box on the whole map, moving once it is zoomed. */
  const [wanted, setWanted] = useState<Tool | null>(null);
  const tool = wanted ?? (home ? "select" : "move");
  const [found, setFound] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** The newest view, as several moves can come before the next drawing. */
  const latest = useRef(view);
  useEffect(() => { latest.current = view; }, [view]);
  const flight = useRef(0);
  useEffect(() => () => cancelAnimationFrame(flight.current), []);

  function show(next: View) {
    latest.current = next;
    setHover(null);
    const values = (axis: typeof xs, [a, b]: Span): [number, number] => [axis.value(a), axis.value(b)];
    setWindow(isHome(next) ? null : { [xKey]: values(xs, next.x), [yKey]: values(ys, next.y) });
  }
  /** At once, as the hand moves. */
  function go(next: View) { cancelAnimationFrame(flight.current); show(next); }
  /** On the way, so the eye can follow. */
  function fly(to: View) {
    cancelAnimationFrame(flight.current);
    if (!motion) return show(to);
    const [start, began] = [latest.current, performance.now()];
    flight.current = requestAnimationFrame(function move(at) {
      const t = Math.min(1, Math.max(0, (at - began) / FLY_MS));
      show(t < 1 ? between(start, to, 1 - (1 - t) ** 3) : to);
      if (t < 1) flight.current = requestAnimationFrame(move);
    });
  }
  const closer = (by: number, at: Spot = { x: 0.5, y: 0.5 }): View => {
    const reach = reachOf(xs, ys);
    return { x: zoomed(xs, latest.current.x, by, at.x, reach), y: zoomed(ys, latest.current.y, by, at.y, reach) };
  };
  const shifted = (x: number, y: number): View => ({ x: moved(xs, latest.current.x, x), y: moved(ys, latest.current.y, y) });

  // The address follows a moment later: browsers allow only so many changes of it.
  const zoomText = xw && yw && !home ? writePicked({ ranges: { [xKey]: xw, [yKey]: yw }, industries: [] }) : null;
  useEffect(() => {
    if (!onZoom || zoomText === zoom) return;
    const wait = setTimeout(() => onZoom(zoomText), 350);
    return () => clearTimeout(wait);
  }, [onZoom, zoom, zoomText]);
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
    const across = (place: number) => EDGE.left + ((place - view.x[0]) / (view.x[1] - view.x[0])) * w;
    const up = (place: number) => EDGE.top + (1 - (place - view.y[0]) / (view.y[1] - view.y[0])) * h;
    const [xTicks, yTicks] = [ticksIn(xs, view.x, Math.min(8, Math.max(3, Math.round(w / 95)))), ticksIn(ys, view.y, Math.min(9, Math.max(3, Math.round(h / 55))))];
    ctx.strokeStyle = ink.line;
    ctx.fillStyle = ink.soft;
    ctx.lineWidth = 1;
    ctx.textAlign = "center";
    for (const tick of xTicks) {
      const x = across(xs.place(tick));
      ctx.beginPath(); ctx.moveTo(x, EDGE.top - ROOM); ctx.lineTo(x, EDGE.top + h + ROOM); ctx.stroke();
    }
    for (const tick of yTicks) {
      const y = up(ys.place(tick));
      ctx.beginPath(); ctx.moveTo(EDGE.left - ROOM, y); ctx.lineTo(EDGE.left + w + ROOM, y); ctx.stroke();
    }
    ctx.save();
    if (!home) { ctx.beginPath(); ctx.rect(EDGE.left - ROOM, EDGE.top - ROOM, w + 2 * ROOM, h + 2 * ROOM); ctx.clip(); }
    // Where each side is nothing at all: the two lines everything is measured from.
    ctx.strokeStyle = ink.text; ctx.globalAlpha = 0.55; ctx.lineWidth = 1.5;
    const [zeroX, zeroY] = [xs.place(0), ys.place(0)];
    if (xTicks.includes(0)) { ctx.beginPath(); ctx.moveTo(across(zeroX), EDGE.top - ROOM); ctx.lineTo(across(zeroX), EDGE.top + h + ROOM); ctx.stroke(); }
    if (yTicks.includes(0)) { ctx.beginPath(); ctx.moveTo(EDGE.left - ROOM, up(zeroY)); ctx.lineTo(EDGE.left + w + ROOM, up(zeroY)); ctx.stroke(); }
    ctx.globalAlpha = 1; ctx.lineWidth = 1;
    // The company in the middle on each side, so a place on the map can be read as more or less than usual.
    const middle = middles && { x: across(shownAt(xs, xs.place(middles.x), view.x)), y: up(shownAt(ys, ys.place(middles.y), view.y)) };
    if (middle) {
      ctx.strokeStyle = ink.soft; ctx.globalAlpha = 0.7; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(middle.x, EDGE.top - ROOM); ctx.lineTo(middle.x, EDGE.top + h + ROOM); ctx.moveTo(EDGE.left - ROOM, middle.y); ctx.lineTo(EDGE.left + w + ROOM, middle.y); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    const at = (b: Bubble) => {
      const to = { x: shownAt(xs, b.x, view.x), y: shownAt(ys, b.y, view.y) };
      const old = step < 1 ? from.current.get(b.company.symbol) : undefined;
      const spot = old ? { x: old.x + (to.x - old.x) * step, y: old.y + (to.y - old.y) * step } : to;
      now.current.set(b.company.symbol, { x: spot.x, y: spot.y });
      return [across(spot.x), up(spot.y)] as const;
    };
    for (const b of bubbles.ghosts) {
      ctx.globalAlpha = 0.5;
      ctx.beginPath(); ctx.arc(across(b.x), up(b.y), b.r * shrink, 0, 7); ctx.strokeStyle = ink.soft; ctx.stroke();
    }
    const sought = found === open ? bubbles.all.find((b) => b.company.symbol === found) : undefined;
    for (const b of sought ? [...bubbles.all.filter((c) => c !== sought), sought] : bubbles.all) {
      const [x, y] = at(b);
      const inside = b === sought || !chosen || chosen.has(b.company.symbol);
      if (b === sought) for (const [more, alpha] of [[16, 0.15], [9, 0.3]]) { ctx.globalAlpha = alpha; ctx.beginPath(); ctx.arc(x, y, b.r * shrink + more, 0, 7); ctx.fillStyle = ink.accent; ctx.fill(); }
      ctx.globalAlpha = inside ? 0.88 : 0.28;
      ctx.beginPath(); ctx.arc(x, y, b.r * shrink, 0, 7);
      ctx.fillStyle = b.color; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = ink.card; ctx.stroke();
      if (b.company.symbol === open) { ctx.globalAlpha = 1; ctx.lineWidth = 2.5; ctx.strokeStyle = ink.text; ctx.stroke(); }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    // The figures come after the bubbles, so a large one at the edge cannot hide them.
    const write = (text: string, x: number, y: number) => { ctx.lineWidth = 3; ctx.strokeStyle = ink.card; ctx.strokeText(text, x, y); ctx.fillText(text, x, y); };
    ctx.fillStyle = ink.soft;
    ctx.textAlign = "center";
    // Very close, two figures can round to the same text: once is enough.
    const once = (ticks: number[], column: typeof xc) => ticks.map((tick) => ({ tick, text: formatChartValue(column, tick) })).filter((t, i, all) => t.text !== all[i - 1]?.text);
    for (const { tick, text } of once(xTicks, xc)) write(text, across(xs.place(tick)), height - 18);
    write(`${xc.label} →`, EDGE.left + w / 2, height - 4);
    ctx.textAlign = "right";
    for (const { tick, text } of once(yTicks, yc)) write(text, EDGE.left - ROOM - 5, up(ys.place(tick)) + 4);
    ctx.textAlign = "left";
    write(`↑ ${yc.label}`, 2, 11);
    const taken: [number, number, number][] = [];
    if (middle && middles) {
      const [left, right, top, bottom] = [EDGE.left - ROOM, EDGE.left + w + ROOM, EDGE.top - ROOM, EDGE.top + h + ROOM];
      // Each corner speaks where it is in view and has room.
      if (!small) for (const [isRight, isTop] of [[false, true], [true, true], [false, false], [true, false]]) {
        const text = cornerText(xc, yc, isRight, isTop);
        const wide = ctx.measureText(text).width;
        const [from, to] = isRight ? [Math.max(left, middle.x), right] : [left, Math.min(right, middle.x)];
        const [high, low] = isTop ? [top, Math.min(bottom, middle.y)] : [Math.max(top, middle.y), bottom];
        if (to - from < 12 || low - high < 44) continue;
        const y = isTop ? high + 24 : low - 8;
        if (to - from >= wide + 16) { const x = isRight ? to - wide - 6 : from + 6; write(text, x, y); taken.push([x, y - 4, wide]); continue; }
        // Too narrow for its words: they stand just across the middle line and point back.
        const pointed = isRight ? `${text} →` : `← ${text}`;
        const long = ctx.measureText(pointed).width;
        const x = isRight ? from - long - 6 : to + 6;
        const room = isRight ? from - left : right - to;
        if (room < long * 2 + 24) continue;
        write(pointed, x, y);
        taken.push([x, y - 4, long]);
      }
      const say = (text: string, x: number, y: number) => { write(text, x, y); taken.push([x, y - 4, ctx.measureText(text).width]); };
      const [xText, yText] = [`Middle ${formatChartValue(xc, middles.x)}`, `Middle ${formatChartValue(yc, middles.y)}`];
      if (middle.x > EDGE.left + 40 && middle.x < right - ctx.measureText(xText).width - 6) say(xText, middle.x + 4, top + 9);
      if (middle.y > EDGE.top + 30 && middle.y < bottom - 20) say(yText, right - ctx.measureText(yText).width - 2, middle.y - 4);
    }
    ctx.fillStyle = ink.text;
    const seen = ([x, y]: readonly [number, number]) => home || (x >= EDGE.left - ROOM && x <= EDGE.left + w + ROOM && y >= EDGE.top - ROOM && y <= EDGE.top + h + ROOM);
    const named = bubbles.all.filter((c) => c !== sought && (!chosen || chosen.has(c.company.symbol)) && seen(at(c))).slice(0, Math.min(MOST_NAMED, Math.round(NAMED * Math.max(1, closest))));
    for (const b of sought && seen(at(sought)) ? [sought, ...named] : named) {
      const [x, y] = at(b);
      const wide = ctx.measureText(b.company.symbol).width;
      const beside = b.r * shrink + 4;
      const left = x + beside + wide > width ? x - beside - wide : x + beside;
      if (b !== sought && taken.some(([a, c, d]) => Math.abs(c - y) < 13 && left < a + d + 4 && a < left + wide + 4)) continue;
      taken.push([left, y, wide]);
      write(b.company.symbol, left, y + 4);
    }
    if (box) {
      const [x, y, bw, bh] = [Math.min(box.x0, box.x1), Math.min(box.y0, box.y1), Math.abs(box.x1 - box.x0), Math.abs(box.y1 - box.y0)];
      ctx.globalAlpha = 0.14; ctx.fillStyle = ink.accent; ctx.fillRect(x, y, bw, bh);
      ctx.globalAlpha = 1; ctx.lineWidth = 1.5; ctx.strokeStyle = ink.accent; ctx.strokeRect(x, y, bw, bh);
    }
  }, [bubbles, chosen, open, box, step, xs, ys, xc, yc, view, home, closest, shrink, middles, found, small]);
  const { ref, width, height } = useCanvas(draw);

  const [plotWide, plotHigh] = [width - EDGE.left - EDGE.right, height - EDGE.top - EDGE.bottom];
  const placeOf = (b: Bubble) => ({
    x: EDGE.left + ((shownAt(xs, b.x, view.x) - view.x[0]) / (view.x[1] - view.x[0])) * plotWide,
    y: EDGE.top + (1 - (shownAt(ys, b.y, view.y) - view.y[0]) / (view.y[1] - view.y[0])) * plotHigh,
  });
  const inPlot = (p: Spot) => p.x >= EDGE.left - ROOM && p.x <= EDGE.left + plotWide + ROOM && p.y >= EDGE.top - ROOM && p.y <= EDGE.top + plotHigh + ROOM;
  /** Where a spot lies on the map, each way from 0 to 1. */
  const partOf = (s: Spot): Spot => ({ x: (s.x - EDGE.left) / plotWide, y: 1 - (s.y - EDGE.top) / plotHigh });
  function nearest(spot: { x: number; y: number }): Bubble | null {
    let best: Bubble | null = null;
    let least = REACH;
    for (const b of bubbles.all) {
      const p = placeOf(b);
      if (!home && !inPlot(p)) continue;
      const away = Math.hypot(p.x - spot.x, p.y - spot.y);
      // Inside a large bubble counts as on it, but a small one lying there wins.
      const score = away <= b.r * shrink ? Math.min(away, REACH - 1) : away - b.r * shrink;
      if (score >= REACH) continue;
      const rank = chosen && !chosen.has(b.company.symbol) ? Math.min(score + OUTSIDE, REACH - 0.5) : score;
      if (rank < least) { least = rank; best = b; }
    }
    return best;
  }
  /** Every finger or button now on the map. */
  const held = useRef(new Map<number, Spot>());
  const pressed = useRef<Spot | null>(null);
  const [moving, setMoving] = useState(false);
  const clearing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(clearing.current), []);

  function press(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0) return;
    const s = spotOf(e);
    cancelAnimationFrame(flight.current);
    held.current.set(e.pointerId, s);
    if (e.pointerType === "mouse") e.currentTarget.setPointerCapture(e.pointerId);
    setHover(null);
    setNote(null);
    clearTimeout(clearing.current);
    // A second finger makes it a pinch, and ends whatever the first one began.
    pressed.current = held.current.size === 1 ? s : null;
    setBox(held.current.size === 1 && tool === "select" ? { x0: s.x, y0: s.y, x1: s.x, y1: s.y } : null);
  }
  function drag(e: React.PointerEvent<HTMLCanvasElement>) {
    const s = spotOf(e);
    const before = held.current.get(e.pointerId);
    if (!before) { if (e.pointerType === "mouse") setHover(nearest(s)); return; }
    const other = [...held.current].find(([id]) => id !== e.pointerId)?.[1];
    held.current.set(e.pointerId, s);
    if (other) {
      const apart = (p: Spot) => Math.max(20, Math.hypot(p.x - other.x, p.y - other.y));
      const middle = partOf({ x: (s.x + other.x) / 2, y: (s.y + other.y) / 2 });
      go(closer(apart(s) / apart(before), middle));
      go(shifted((before.x - s.x) / 2 / plotWide, (s.y - before.y) / 2 / plotHigh));
    } else if (box) setBox({ ...box, x1: s.x, y1: s.y });
    else if (tool === "move" && pressed.current) {
      if (!moving && Math.hypot(s.x - pressed.current.x, s.y - pressed.current.y) < STILL) { held.current.set(e.pointerId, before); return; }
      setMoving(true);
      go(shifted((before.x - s.x) / plotWide, (s.y - before.y) / plotHigh));
    }
  }
  function release(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!held.current.delete(e.pointerId)) return;
    const [start, end] = [pressed.current, spotOf(e)];
    pressed.current = null;
    setMoving(false);
    setBox(null);
    if (!start || moving) return;
    if (!box || (Math.abs(end.x - start.x) < STILL && Math.abs(end.y - start.y) < STILL)) {
      const hit = nearest(start);
      onOpen(hit?.company.symbol ?? null);
      // An empty spot lets go of the pick, unless a second click follows: that one zooms.
      if (!hit && chosen && tool === "select") clearing.current = setTimeout(() => onPick(NOTHING_PICKED), TWICE_MS);
      return;
    }
    const range = (axis: typeof xs, span: Span, one: number, two: number): [number, number] => {
      const [a, b] = [one, two].sort((m, n) => m - n).map((part) => span[0] + part * (span[1] - span[0]));
      return [edgeValue(axis, span, a, "low"), edgeValue(axis, span, b, "high")];
    };
    const [from, to] = [partOf(start), partOf(end)];
    const next = afterBox(companies, picked, { [xKey]: range(xs, view.x, from.x, to.x), [yKey]: range(ys, view.y, from.y, to.y) });
    if (next) onPick(next); else setNote("No company in that box.");
  }
  function leave(e: React.PointerEvent<HTMLCanvasElement>) {
    held.current.delete(e.pointerId);
    pressed.current = null;
    setMoving(false);
    setBox(null);
  }

  // The page scrolls with the wheel; zooming wants Ctrl or a pinch, as in the 3D market. React's own listener could not stop the browser's zoom.
  const onWheel = useEffectEvent((e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const edge = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    // Two fingers on a touchpad arrive here as many small steps, 100 for a stretch of e times: a little more than that follows the hand well. A wheel sends 100 at once.
    go(closer(Math.exp(-Math.max(-0.4, Math.min(0.4, e.deltaY * 0.017))), partOf({ x: e.clientX - edge.left, y: e.clientY - edge.top })));
  });
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const wheel = (e: WheelEvent) => onWheel(e);
    const pinch = (e: TouchEvent) => { if (e.touches.length > 1) e.preventDefault(); };
    canvas.addEventListener("wheel", wheel, { passive: false });
    canvas.addEventListener("touchmove", pinch, { passive: false });
    return () => { canvas.removeEventListener("wheel", wheel); canvas.removeEventListener("touchmove", pinch); };
  }, [ref]);

  function keyed(e: React.KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape" && chosen) return onPick(NOTHING_PICKED);
    const next = { "+": () => closer(1.6), "=": () => closer(1.6), "-": () => closer(1 / 1.6), "0": () => HOME, ArrowLeft: () => shifted(-0.15, 0), ArrowRight: () => shifted(0.15, 0), ArrowUp: () => shifted(0, 0.15), ArrowDown: () => shifted(0, -0.15) }[e.key];
    if (!next || (home && e.key.startsWith("Arrow"))) return;
    e.preventDefault();
    fly(next());
  }
  function find(company: Explored) {
    const bubble = bubbles.all.find((b) => b.company.symbol === company.symbol);
    onOpen(company.symbol);
    setFound(company.symbol);
    setNote(bubble ? null : `${company.name} is not on the map: no figure for one of the two.`);
    if (!bubble) return;
    const near = (axis: typeof xs, span: Span, place: number): Span => { const half = Math.min(FOUND, span[1] - span[0]) / 2; return kept(axis, [place - half, place + half]); };
    fly({ x: near(xs, latest.current.x, bubble.x), y: near(ys, latest.current.y, bubble.y) });
  }
  const picks = chosen ? bubbles.all.filter((b) => chosen.has(b.company.symbol)) : [];
  const buttons = <ZoomButtons small={small} home={home} closest={isClosest(view)} widest={isWidest(view, xs, ys)} onAll={() => fly({ x: xs.full, y: ys.full })} onZoom={(by) => fly(closer(by))} onReset={() => fly(HOME)} onPicks={picks.length ? () => fly({ x: around(xs, picks.map((b) => b.x)), y: around(ys, picks.map((b) => b.y)) }) : undefined} />;

  const tip = hover && placeOf(hover);
  const missing = companies.length - bubbles.all.length;
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {!small && (
        <div className="flex flex-wrap items-center gap-2">
          <ToolSwitch tool={tool} onTool={setWanted} />
          <FindCompany companies={companies} onFind={find} />
          <div className="ml-auto">{buttons}</div>
        </div>
      )}
      <div className="relative min-h-0 flex-1">
        <canvas
          ref={ref}
          role="img"
          aria-label={`${bubbles.all.length} companies by ${xc.label} and ${yc.label}. The table below holds the same companies. Plus and minus zoom, the arrows move, 0 shows the whole map.`}
          tabIndex={0}
          className={cn("absolute inset-0 h-full w-full rounded-md outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50", home ? "touch-pan-y" : "touch-none", tool === "select" ? "cursor-crosshair" : moving ? "cursor-grabbing" : "cursor-grab")}
          onPointerDown={press}
          onPointerMove={drag}
          onPointerUp={release}
          onPointerCancel={leave}
          onPointerLeave={() => setHover(null)}
          onDoubleClick={(e) => { clearTimeout(clearing.current); const edge = e.currentTarget.getBoundingClientRect(); fly(closer(2, partOf({ x: e.clientX - edge.left, y: e.clientY - edge.top }))); }}
          onKeyDown={keyed}
        />
        {hover && tip && <Tip company={hover.company} columns={[xc, yc, sc, tc]} {...tip} width={width} />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TintLegend tint={tint} column={tc} />
        {small && <div className="flex items-center gap-1"><ToolSwitch small tool={tool} onTool={setWanted} />{buttons}</div>}
        <p className={cn("text-[11px] text-muted-foreground", small && "sr-only")} aria-live="polite">
          {note && <strong className="font-medium text-foreground">{note} </strong>}
          {tool === "select" ? (chosen ? "Drag another box, or click an empty spot to clear." : "Drag a box to keep a group.") : "Drag to move. The list below stays the same."} Pinch on a touchpad or screen, or Ctrl and wheel, to zoom.{missing > 0 && ` ${missing} not shown: no figure for one of the two.`}
        </p>
      </div>
    </div>
  );
}
