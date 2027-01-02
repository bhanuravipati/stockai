/** The sums behind the explorer's pictures. Pure. */

/** Sorted, from the smallest. */
const sorted = (values: number[]) => [...values].sort((a, b) => a - b);
const at = (ordered: number[], part: number) => ordered[Math.round(part * (ordered.length - 1))];

export interface Scale {
  /** What the axis shows: a few extreme companies would squeeze all others into a corner, so they stand on the edge. */
  low: number;
  high: number;
  log: boolean;
  /** 0 to 1, and back. */
  place: (value: number) => number;
  value: (place: number) => number;
  ticks: number[];
}

/** Such a spread between ordinary companies only fits on an axis that multiplies. */
const WIDE = 25;

export function scaleOf(values: number[], { ticks = 5, zero = false } = {}): Scale {
  const ordered = sorted(values);
  let [low, high] = ordered.length ? [at(ordered, 0.02), at(ordered, 0.98)] : [0, 1];
  const log = !zero && low > 0 && at(ordered, 0.95) / at(ordered, 0.05) > WIDE;
  if (zero) low = Math.min(0, low);
  if (low === high) [low, high] = low === 0 ? [0, 1] : [low - Math.abs(low) / 2, high + Math.abs(high) / 2];
  const [a, b] = log ? [Math.log(low), Math.log(high)] : [low, high];
  const place = (v: number) => (log && v <= 0 ? 0 : Math.min(1, Math.max(0, ((log ? Math.log(v) : v) - a) / (b - a))));
  const value = (p: number) => { const v = a + p * (b - a); return log ? Math.exp(v) : v; };
  return { low, high, log, place, value, ticks: log ? logTicks(low, high, ticks) : linearTicks(low, high, ticks) };
}

export function linearTicks(low: number, high: number, count: number): number[] {
  const rough = (high - low) / count;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * size).find((s) => s >= rough)!;
  const out: number[] = [];
  for (let i = Math.ceil(low / step); i * step <= high + step * 1e-9; i++) out.push(Number((i * step).toPrecision(12)));
  return out;
}
export function logTicks(low: number, high: number, count: number): number[] {
  const all: number[] = [];
  for (let power = Math.floor(Math.log10(low)); 10 ** power <= high; power++) for (const n of [1, 2, 5]) all.push(Number((n * 10 ** power).toPrecision(3)));
  const inside = all.filter((v) => v >= low && v <= high);
  const every = Math.max(1, Math.ceil(inside.length / count));
  return inside.filter((_, i) => i % every === 0);
}

/** How many values fall in each equal part of the scale. */
export function bins(values: number[], scale: Scale, count: number): number[] {
  const out = new Array<number>(count).fill(0);
  for (const v of values) out[Math.min(count - 1, Math.floor(scale.place(v) * count))]++;
  return out;
}

/** The part of the others a value beats, from 0 to 1. `lowerIsBetter` turns it round. */
export function standing(value: number, others: number[], lowerIsBetter = false): number {
  if (others.length < 2) return 0.5;
  const below = others.filter((o) => o < value).length;
  const same = others.filter((o) => o === value).length;
  const part = (below + Math.max(0, same - 1) / 2) / (others.length - 1);
  return Math.min(1, Math.max(0, lowerIsBetter ? 1 - part : part));
}

export interface Tile { x: number; y: number; w: number; h: number }

/** A squarified treemap: a tile for each size, in the order given, which should be largest first. */
export function treemap(sizes: number[], { x, y, w, h }: Tile): Tile[] {
  const total = sizes.reduce((a, b) => a + b, 0);
  if (!(total > 0) || w <= 0 || h <= 0) return sizes.map(() => ({ x, y, w: 0, h: 0 }));
  const areas = sizes.map((s) => (s / total) * w * h);
  const out: Tile[] = [];
  const worst = (sum: number, big: number, small: number, side: number) => Math.max((side * side * big) / (sum * sum), (sum * sum) / (side * side * small));
  for (let from = 0; from < areas.length; ) {
    const side = Math.min(w, h);
    let [to, sum] = [from + 1, areas[from]];
    while (to < areas.length && worst(sum + areas[to], areas[from], areas[to], side) <= worst(sum, areas[from], areas[to - 1], side)) sum += areas[to++];
    const depth = side > 0 ? sum / side : 0;
    let along = 0;
    for (let i = from; i < to; i++) {
      const length = sum > 0 ? (areas[i] / sum) * side : 0;
      out.push(w >= h ? { x, y: y + along, w: depth, h: length } : { x: x + along, y, w: length, h: depth });
      along += length;
    }
    if (w >= h) { x += depth; w = Math.max(0, w - depth); } else { y += depth; h = Math.max(0, h - depth); }
    from = to;
  }
  return out;
}

/** Companies together by a name, the largest group first and the largest company first in each. */
export function grouped<T>(items: T[], nameOf: (item: T) => string, sizeOf: (item: T) => number): { name: string; size: number; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const item of items) { const name = nameOf(item); const list = groups.get(name); if (list) list.push(item); else groups.set(name, [item]); }
  return [...groups].map(([name, list]) => ({ name, size: list.reduce((t, i) => t + sizeOf(i), 0), items: list.sort((a, b) => sizeOf(b) - sizeOf(a)) })).sort((a, b) => b.size - a.size);
}
