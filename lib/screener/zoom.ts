/** The sums behind zooming the map. Pure. A place is a part of an axis: 0 to 1 is what it shows before any zoom. */
import { linearTicks, logTicks, type Scale } from "./shapes";

export type Span = [number, number];
export interface View { x: Span; y: Span }
export const HOME: View = { x: [0, 1], y: [0, 1] };
/** The closest look: this part of the axis fills the map. */
export const CLOSEST = 1 / 40;
/** This far from the first view, extreme companies have left the edge and stand where their figures say. */
const TRUE_FROM = 0.1;
/** Air around everybody in the widest view. */
const AIR = 0.03;

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const widthOf = ([a, b]: Span) => b - a;

export interface Axis extends Scale {
  /** The widest view: zero and every company, each at its own figure. */
  full: Span;
}

/** The same axis, going on past its ends as far as anyone asks. One that multiplies runs evenly through zero, as no power reaches it. */
export function longAxis(scale: Scale, values: number[]): Axis {
  const { low, high, log } = scale;
  const size = log ? Math.log(high / low) : high - low;
  const place = (v: number) => {
    if (!log) return (v - low) / size;
    if (v >= low) return Math.log(v / low) / size;
    return v > -low ? (v / low - 1) / size : -(2 + Math.log(-v / low)) / size;
  };
  const value = (p: number) => {
    if (!log) return low + p * size;
    const steps = p * size;
    if (steps >= 0) return low * Math.exp(steps);
    return steps > -2 ? low * (1 + steps) : -low * Math.exp(-steps - 2);
  };
  const ends = [0, 1, place(0), place(values.reduce((a, b) => Math.min(a, b), low)), place(values.reduce((a, b) => Math.max(a, b), high))];
  const [first, last] = [Math.min(...ends), Math.max(...ends)];
  const air = (last - first) * AIR;
  return { ...scale, place, value, full: [first - air, last + air] };
}

/** 0 on the first view, where extreme companies stand on the edge; 1 once they stand at their own figure. Between the two they travel. */
function truth(axis: Axis, [a, b]: Span): number {
  const far = (p: number, q: number) => Math.max(Math.abs(p), Math.abs(q - 1));
  return clamp((far(a, b) - 1e-6) / Math.min(TRUE_FROM, far(...axis.full)), 0, 1);
}
/** Where a company is drawn. */
export function shownAt(axis: Axis, place: number, span: Span): number {
  const edge = clamp(place, 0, 1);
  return edge + truth(axis, span) * (place - edge);
}

/** No closer, wider or further out than the map goes. */
export function kept(axis: Axis, span: Span): Span {
  const [low, high] = axis.full;
  const width = clamp(widthOf(span), CLOSEST, high - low);
  const from = clamp((span[0] + span[1]) / 2 - width / 2, low, high - width);
  return [from, from + width];
}
/** How many times wider than at first the widest view is, as a power. */
const room = (axis: Axis) => Math.log(widthOf(axis.full));
/** The larger of the two, so that both sides of the map reach their widest together. */
export const reachOf = (x: Axis, y: Axis) => Math.max(room(x), room(y));
/** Closer when `by` is above 1. What lies `at` (0 to 1 across the map) stays under the pointer. */
export function zoomed(axis: Axis, span: Span, by: number, at = 0.5, reach = room(axis)): Span {
  const now = Math.log(widthOf(span));
  const level = (now > 0 ? (now / room(axis)) * reach : now) - Math.log(by);
  const width = clamp(Math.exp(level > 0 ? (level / reach) * room(axis) : level), CLOSEST, widthOf(axis.full));
  const from = span[0] + at * (widthOf(span) - width);
  // On the way out the first view comes by, rather than one beside it.
  if (by < 1 && width <= 1 && span[0] >= -1e-9 && span[1] <= 1 + 1e-9) { const start = clamp(from, 0, 1 - width); return [start, start + width]; }
  return kept(axis, [from, from + width]);
}
/** `by` is a part of the map, not of the axis. */
export const moved = (axis: Axis, span: Span, by: number): Span => kept(axis, [span[0] + by * widthOf(span), span[1] + by * widthOf(span)]);

/** The window that holds all of these, with some air around them. */
export function around(axis: Axis, places: number[], least = 0.1): Span {
  if (!places.length) return [0, 1];
  const low = places.reduce((a, b) => Math.min(a, b));
  const high = places.reduce((a, b) => Math.max(a, b));
  const half = Math.max(least, (high - low) * 1.3) / 2;
  return kept(axis, [(low + high) / 2 - half, (low + high) / 2 + half]);
}

export const isHome = ({ x, y }: View) => [x, y].every(([a, b]) => Math.abs(a) < 0.001 && Math.abs(b - 1) < 0.001);
export const isClosest = (view: View) => widthOf(view.x) <= CLOSEST * 1.001 && widthOf(view.y) <= CLOSEST * 1.001;
export const isWidest = (view: View, x: Axis, y: Axis) => widthOf(view.x) >= widthOf(x.full) * 0.999 && widthOf(view.y) >= widthOf(y.full) * 0.999;
/** How much closer than at first, by the axis that is closest. Below 1 when further out. */
export const closeness = (view: View) => 1 / Math.min(widthOf(view.x), widthOf(view.y));
/** Part of the way: every step grows or shrinks the view by the same share, so a far way out does not begin with a leap. */
export function between(a: View, b: View, t: number): View {
  const mix = (p: Span, q: Span): Span => {
    const [from, to] = [widthOf(p), widthOf(q)];
    const part = Math.abs(to / from - 1) < 1e-3 ? t : (from * (to / from) ** t - from) / (to - from);
    return [p[0] + (q[0] - p[0]) * part, p[1] + (q[1] - p[1]) * part];
  };
  return { x: mix(a.x, b.x), y: mix(a.y, b.y) };
}

/** What a box edge means. At the end of the axis, or where extreme companies stand on the edge, it takes everyone beyond. */
export function edgeValue(axis: Axis, span: Span, place: number, side: "low" | "high"): number {
  const real = truth(axis, span);
  const near = 0.005 * widthOf(span);
  const [low, high] = real ? axis.full : [0, 1];
  if (side === "low" && place <= low + near) return -1e15;
  if (side === "high" && place >= high - near) return 1e15;
  const edge = clamp(place, 0, 1);
  return axis.value(real ? edge + (place - edge) / real : edge);
}

/** The figures written along the axis for what is in view, zero always among them: finer ones when closer. */
export function ticksIn(axis: Axis, span: Span, count = 5): number[] {
  // While extreme companies are still on their way, a figure beyond the first view would not fit them yet.
  const [a, b] = truth(axis, span) < 1 ? [Math.max(0, span[0]), Math.min(1, span[1])] : span;
  const [from, to] = [axis.value(a), axis.value(b)];
  if (!(to > from)) return [];
  let all = linearTicks(from, to, count);
  if (axis.log && (from <= 0 || to / from > 3)) {
    const powers = (low: number, high: number) => (high > Math.max(low, axis.low / 2) ? logTicks(Math.max(low, axis.low / 2), high, count) : []);
    const some = [...powers(-to, -from).map((v) => -v).reverse(), ...(from <= 0 && to >= 0 ? [0] : []), ...powers(from, to)];
    if (some.length > 1) all = some;
  }
  const gap = (widthOf(span) / count) * 0.55;
  let last = -Infinity;
  return all.filter((v) => {
    const p = axis.place(v);
    if (v !== 0 && ((from <= 0 && to >= 0 && Math.abs(p - axis.place(0)) < gap) || p - last < gap)) return false;
    last = p;
    return true;
  });
}

export function middleOf(values: number[]): number | null {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const half = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[half] : (ordered[half - 1] + ordered[half]) / 2;
}

/** Companies by name or symbol, the closest match first; the order given decides between equals. */
export function findByName<T extends { symbol: string; name: string }>(companies: T[], text: string, most = 6): T[] {
  const asked = text.trim().toLowerCase();
  if (!asked) return [];
  const rank = ({ symbol, name }: T) => {
    const [s, n] = [symbol.toLowerCase(), name.toLowerCase()];
    return s === asked ? 0 : s.startsWith(asked) || n.startsWith(asked) ? 1 : n.includes(` ${asked}`) ? 2 : s.includes(asked) || n.includes(asked) ? 3 : 4;
  };
  return companies.map((company) => ({ company, at: rank(company) })).filter((c) => c.at < 4).sort((a, b) => a.at - b.at).slice(0, most).map((c) => c.company);
}
