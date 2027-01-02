/**
 * Every signal on the Technical tab. Each is written once, for the bullish side; the bearish one runs the same test on
 * prices turned upside down (`flipped`), so a fix to one is a fix to both. Inside a test "above" and "high" therefore mean
 * "further to the good side", and sizes are compared as shares of a price without its sign.
 */
import { bands, highestBefore, macdLines, rsiLine, sma } from "./series";

export interface Bar { date: string; open: number; high: number; low: number; close: number; volume: number }
export type Side = "up" | "down";
export type Group = "trend" | "strength" | "breakout" | "volume" | "momentum" | "pattern" | "candle";
export interface Spot { index: number; price: number }
/** What a test found on a day: the price that would undo it, and the points to mark on the chart. */
export interface Found { undo: number | null; shape: Spot[] }

export interface Prepared {
  bars: Bar[];
  close: number[];
  nifty: (number | null)[] | null;
  s50: number[]; s200: number[]; rsi: number[]; macd: number[]; signal: number[];
  middle: number[]; spread: number[]; usual: number[]; yearHigh: number[];
  /** Lows and highs with no lower or higher bar on either side, usable only `SWING` days later. */
  lows: number[]; highs: number[];
}

/** Trading days on either side of a turning point. */
const SWING = 5;
const YEAR = 250;
const HALF = 126;
/** How much more than usual counts as heavy volume, and as a very heavy day. */
const HEAVY = 1.5;
const VERY_HEAVY = 2.5;
/** Two turning points are at one level when they are this close. */
const SAME = 0.03;

const change = (from: number, to: number) => (to - from) / Math.abs(from);
const near = (a: number, b: number, by: number) => Math.abs(change(a, b)) <= by;

export function prepare(bars: Bar[], nifty: (number | null)[] | null = null): Prepared {
  const close = bars.map((b) => b.close);
  const { macd, signal } = macdLines(close);
  const { middle, spread } = bands(close);
  const [lows, highs]: [number[], number[]] = [[], []];
  for (let i = SWING; i < bars.length - SWING; i++) {
    let [low, high] = [true, true];
    for (let j = i - SWING; j <= i + SWING; j++) {
      if (bars[j].low < bars[i].low || (j < i && bars[j].low === bars[i].low)) low = false;
      if (bars[j].high > bars[i].high || (j < i && bars[j].high === bars[i].high)) high = false;
    }
    if (low) lows.push(i);
    if (high) highs.push(i);
  }
  return {
    bars, close, nifty, macd, signal, middle, spread, lows, highs,
    s50: sma(close, 50), s200: sma(close, 200), rsi: rsiLine(close),
    usual: sma(bars.map((b) => b.volume), 50), yearHigh: highestBefore(bars.map((b) => b.high), YEAR),
  };
}

export const flipped = (bars: Bar[]): Bar[] => bars.map((b) => ({ ...b, open: -b.open, high: -b.low, low: -b.high, close: -b.close }));

/** Shares traded on `i` against the 50 days before it. */
export const volumeTimes = (p: Prepared, i: number): number => (p.usual[i - 1] > 0 ? p.bars[i].volume / p.usual[i - 1] : 0);
const crosses = (a: number[], b: number[], i: number) => a[i] > b[i] && a[i - 1] <= b[i - 1];
/** The newest turning points already known on day `i`, newest first. */
function known(turns: number[], i: number, count: number): number[] {
  let [from, to] = [0, turns.length];
  while (from < to) { const mid = (from + to) >> 1; if (turns[mid] + SWING <= i) from = mid + 1; else to = mid; }
  return turns.slice(Math.max(0, from - count), from).reverse();
}
const highest = (p: Prepared, from: number, to: number) => { let best = from; for (let j = from; j <= to; j++) if (p.bars[j].high > p.bars[best].high) best = j; return best; };
const lowAt = (p: Prepared, index: number): Spot => ({ index, price: p.bars[index].low });
const highAt = (p: Prepared, index: number): Spot => ({ index, price: p.bars[index].high });
const closeAt = (p: Prepared, index: number): Spot => ({ index, price: p.close[index] });
const body = (b: Bar) => b.close - b.open;
const fell = (p: Prepared, i: number) => p.close[i - 1] < p.close[i - 6];

type Test = (p: Prepared, i: number) => Found | null;

/** Above a price at which it turned back at least twice in the last year. */
function throughLevel(p: Prepared, i: number): Found | null {
  if (!(p.close[i] > p.close[i - 1]) || volumeTimes(p, i) < HEAVY) return null;
  const turns = known(p.highs, i, 60).filter((t) => t >= i - YEAR);
  for (const t of turns) {
    const level = p.bars[t].high;
    if (!(p.close[i] > level && p.close[i - 1] <= level)) continue;
    const same = turns.filter((o) => p.bars[o].high <= level && near(level, p.bars[o].high, 0.02));
    if (same.length >= 2 && same[0] - same[same.length - 1] >= 15) return { undo: level, shape: [...same.reverse().map((o) => ({ index: o, price: level })), { index: i, price: level }] };
  }
  return null;
}

/** Two lows at one level with a clear rise between them, and a close over the top of that rise. */
function doubleBottom(p: Prepared, i: number): Found | null {
  const [second, ...before] = known(p.lows, i, 8);
  if (second === undefined || i - second > 40) return null;
  const first = before.find((l) => second - l >= 15 && second - l <= 100 && near(p.bars[l].low, p.bars[second].low, SAME));
  if (first === undefined) return null;
  const top = highest(p, first, second);
  const neck = p.bars[top].high;
  if (change(Math.min(p.bars[first].low, p.bars[second].low), neck) < 0.08 || !(p.close[i] > neck && p.close[i - 1] <= neck)) return null;
  return { undo: p.bars[second].low, shape: [lowAt(p, first), highAt(p, top), lowAt(p, second), { index: i, price: neck }] };
}

/** Three lows with the middle one clearly deepest, and a close over the line across the tops between them. */
function headAndShoulders(p: Prepared, i: number): Found | null {
  const turns = known(p.lows, i, 10);
  const right = turns[0];
  if (right === undefined || i - right > 40) return null;
  for (const head of turns.slice(1)) {
    const left = turns.find((l) => l < head && head - l >= 10 && near(p.bars[l].low, p.bars[right].low, 0.05));
    if (left === undefined || right - head < 10 || right - left > 150) continue;
    // One side many times as long as the other is no longer this shape.
    if (Math.max(head - left, right - head) > 2.5 * Math.min(head - left, right - head)) continue;
    if (!(change(p.bars[head].low, Math.min(p.bars[left].low, p.bars[right].low)) >= 0.03)) continue;
    const [a, b] = [highest(p, left, head), highest(p, head, right)];
    const line = (at: number) => p.bars[a].high + ((p.bars[b].high - p.bars[a].high) * (at - a)) / (b - a);
    if (b === a || !near(p.bars[a].high, p.bars[b].high, 0.06) || !(p.close[i] > line(i) && p.close[i - 1] <= line(i - 1))) continue;
    return { undo: p.bars[right].low, shape: [lowAt(p, left), highAt(p, a), lowAt(p, head), highAt(p, b), lowAt(p, right), { index: i, price: line(i) }] };
  }
  return null;
}

/** A lower low in the price while RSI made a higher one. Known `SWING` days after the second low. */
function divergence(p: Prepared, i: number): Found | null {
  const [second, first] = known(p.lows, i, 2);
  if (second === undefined || first === undefined || i !== second + SWING || second - first > 60) return null;
  if (!(p.bars[second].low < p.bars[first].low && p.rsi[first] < 40 && p.rsi[second] >= p.rsi[first] + 3)) return null;
  return { undo: p.bars[second].low, shape: [lowAt(p, first), lowAt(p, second)] };
}

/** The bands were at their narrowest in six months within the last ten days, and the price leaves them. */
function squeeze(p: Prepared, i: number): Found | null {
  const edge = (at: number) => p.middle[at] + 2 * p.spread[at];
  if (!(p.close[i] > edge(i) && p.close[i - 1] <= edge(i - 1))) return null;
  const width = (at: number) => p.spread[at] / Math.abs(p.middle[at]);
  let [least, when] = [Infinity, -1];
  for (let j = i - 120; j < i; j++) if (width(j) < least) [least, when] = [width(j), j];
  return i - when <= 10 ? { undo: p.middle[i], shape: [closeAt(p, when), closeAt(p, i)] } : null;
}

/** Shares traded on days that rose over those on days that fell, in 50 days. */
export function buyersTimes(p: Prepared, i: number): number | null {
  let [up, down] = [0, 0];
  for (let j = i - 49; j <= i; j++) { if (p.close[j] > p.close[j - 1]) up += p.bars[j].volume; else if (p.close[j] < p.close[j - 1]) down += p.bars[j].volume; }
  return down > 0 && up > 0 ? up / down : null;
}

/** How much more (or less) the share moved than the Nifty in six months, in points of 1. */
export function overNifty(p: Prepared, i: number): number | null {
  const [then, now] = [p.nifty?.[i - HALF], p.nifty?.[i]];
  return then && now ? change(p.close[i - HALF], p.close[i]) - Math.sign(p.close[i]) * (now / then - 1) : null;
}

export const isTrend = (p: Prepared, i: number) => p.close[i] > p.s50[i] && p.s50[i] > p.s200[i] && p.s200[i] > p.s200[i - 20];
export const isHalfTrend = (p: Prepared, i: number) => p.close[i] > p.s200[i] && p.s200[i] > p.s200[i - 20];
/** Ten percent of the price, whichever way the prices are turned. */
export const isNearHigh = (p: Prepared, i: number) => change(p.yearHigh[i], p.close[i]) >= -0.1;
export const BEATS_BY = 0.05;
export const BUYERS = 1.3;

interface Words { name: string; about: string; undo: string }
/** `gone`: undone on a later day, where no single price says so. */
interface Pair { id: string; group: Group; state?: true; lasts: number; test: Test; gone?: (p: Prepared, i: number) => boolean; up: Words; down: Words }

const w = (name: string, about: string, undo: string): Words => ({ name, about, undo });
const PAIRS: Pair[] = [
  { id: "trend", group: "trend", state: true, lasts: 0, test: (p, i) => (isTrend(p, i) ? { undo: p.s50[i], shape: [closeAt(p, i)] } : null),
    up: w("Clear uptrend", "The price is above its 50-day average, which is above a rising 200-day one. Short and long term point up together.", "A close below the 50-day average"),
    down: w("Clear downtrend", "The price is below its 50-day average, which is below a falling 200-day one. Short and long term point down together.", "A close above the 50-day average") },
  { id: "cross", group: "trend", lasts: 30, test: (p, i) => (crosses(p.s50, p.s200, i) ? { undo: null, shape: [{ index: i, price: p.s200[i] }] } : null), gone: (p, i) => p.s50[i] < p.s200[i],
    up: w("Golden cross", "The 50-day average has gone over the 200-day one. It comes late: much of the rise is already done.", "The 50-day average going back under the 200-day one"),
    down: w("Death cross", "The 50-day average has gone under the 200-day one. It comes late: much of the fall is already done.", "The 50-day average going back over the 200-day one") },
  { id: "long-average", group: "trend", lasts: 15, test: (p, i) => (crosses(p.close, p.s200, i) ? { undo: p.s200[i], shape: [closeAt(p, i)] } : null),
    up: w("Back above the 200-day average", "The price has closed above its average of the last 200 days, a line many large investors watch.", "A close back below the 200-day average"),
    down: w("Fell below the 200-day average", "The price has closed below its average of the last 200 days, a line many large investors watch.", "A close back above the 200-day average") },

  { id: "near-high", group: "strength", state: true, lasts: 0, test: (p, i) => (isNearHigh(p, i) ? { undo: p.yearHigh[i] - 0.1 * Math.abs(p.yearHigh[i]), shape: [{ index: i, price: p.yearHigh[i] }] } : null),
    up: w("Near its 52-week high", "Within a tenth of its highest price in a year. Strong shares tend to sit close to their highs.", "A close more than a tenth below the 52-week high"),
    down: w("Near its 52-week low", "Within a tenth of its lowest price in a year. Weak shares tend to sit close to their lows.", "A close more than a tenth above the 52-week low") },
  { id: "new-high", group: "strength", lasts: 20, test: (p, i) => (p.close[i] > p.yearHigh[i] ? { undo: p.yearHigh[i], shape: [{ index: i, price: p.yearHigh[i] }] } : null),
    up: w("New 52-week high", "It closed above every price of the last year, so nobody who bought in that time is sitting on a loss.", "A close back below the old high"),
    down: w("New 52-week low", "It closed below every price of the last year, so everybody who bought in that time is sitting on a loss.", "A close back above the old low") },
  { id: "nifty", group: "strength", state: true, lasts: 0, test: (p, i) => { const over = overNifty(p, i); return over !== null && over >= BEATS_BY ? { undo: null, shape: [closeAt(p, i - HALF), closeAt(p, i)] } : null; },
    up: w("Beating the Nifty", "Over six months it did at least 5 points better than the Nifty 50.", "Its lead over the Nifty shrinking to under 5 points"),
    down: w("Behind the Nifty", "Over six months it did at least 5 points worse than the Nifty 50.", "Its gap to the Nifty shrinking to under 5 points") },

  { id: "level", group: "breakout", lasts: 20, test: throughLevel,
    up: w("Breaks through resistance", "On heavy volume it closed above a price where it had turned back at least twice.", "A close back below that price"),
    down: w("Breaks below support", "On heavy volume it closed below a price where it had held at least twice.", "A close back above that price") },
  { id: "squeeze", group: "breakout", lasts: 15, test: squeeze,
    up: w("Wakes up, and rises", "After its quietest spell in six months, the price left its Bollinger bands at the top.", "A close below the middle band"),
    down: w("Wakes up, and falls", "After its quietest spell in six months, the price left its Bollinger bands at the bottom.", "A close above the middle band") },

  { id: "volume-side", group: "volume", state: true, lasts: 0, test: (p, i) => ((buyersTimes(p, i) ?? 0) >= BUYERS ? { undo: null, shape: [closeAt(p, i - 49), closeAt(p, i)] } : null),
    up: w("More volume on rising days", "In 50 days, at least 1.3 times as many shares changed hands on days it rose as on days it fell.", "Volume evening out between rising and falling days"),
    down: w("More volume on falling days", "In 50 days, at least 1.3 times as many shares changed hands on days it fell as on days it rose.", "Volume evening out between rising and falling days") },
  { id: "volume-day", group: "volume", lasts: 10, test: (p, i) => (volumeTimes(p, i) >= VERY_HEAVY && change(p.close[i - 1], p.close[i]) >= 0.03 ? { undo: p.bars[i].low, shape: [closeAt(p, i)] } : null),
    up: w("Big rise on very heavy volume", "It rose 3% or more with at least 2.5 times its usual volume. Many took part, not a few.", "A close below that day's lowest price"),
    down: w("Big fall on very heavy volume", "It fell 3% or more with at least 2.5 times its usual volume. Many took part, not a few.", "A close above that day's highest price") },

  { id: "macd", group: "momentum", lasts: 10, test: (p, i) => (crosses(p.macd, p.signal, i) ? { undo: null, shape: [closeAt(p, i)] } : null), gone: (p, i) => p.macd[i] < p.signal[i],
    up: w("MACD turns up", "The gap between its quick and slow averages has started to widen upwards.", "MACD going back under its signal line"),
    down: w("MACD turns down", "The gap between its quick and slow averages has started to widen downwards.", "MACD going back over its signal line") },
  { id: "rsi", group: "momentum", lasts: 10, test: (p, i) => (p.rsi[i] > 30 && p.rsi[i - 1] <= 30 ? { undo: null, shape: [closeAt(p, i)] } : null), gone: (p, i) => p.rsi[i] < 30,
    up: w("RSI back over 30", "It had fallen unusually fast, and the selling has eased.", "RSI going back under 30"),
    down: w("RSI back under 70", "It had risen unusually fast, and the buying has eased.", "RSI going back over 70") },
  { id: "divergence", group: "momentum", lasts: 15, test: divergence,
    up: w("Falls are losing force", "The price made a lower low but RSI did not. It is called a bullish divergence.", "A close below the second low"),
    down: w("Rises are losing force", "The price made a higher high but RSI did not. It is called a bearish divergence.", "A close above the second high") },

  { id: "double", group: "pattern", lasts: 20, test: doubleBottom,
    up: w("Double bottom", "It fell to the same price twice, held, and has now closed above the top between the two.", "A close below the second low"),
    down: w("Double top", "It rose to the same price twice, failed, and has now closed below the low between the two.", "A close above the second high") },
  { id: "shoulders", group: "pattern", lasts: 20, test: headAndShoulders,
    up: w("Inverse head and shoulders", "Three lows, the middle one deepest, and a close above the line across the tops between them.", "A close below the last low"),
    down: w("Head and shoulders", "Three highs, the middle one tallest, and a close below the line across the lows between them.", "A close above the last high") },

  { id: "engulfing", group: "candle", lasts: 3, test: (p, i) => { const [x, y] = [p.bars[i], p.bars[i - 1]]; return fell(p, i) && body(y) < 0 && body(x) > 0 && x.close >= y.open && x.open <= y.close && body(x) > -body(y) ? { undo: Math.min(x.low, y.low), shape: [closeAt(p, i)] } : null; },
    up: w("Bullish engulfing candle", "After a fall, a rising day covered the whole falling day before it.", "A close below the two days' lowest price"),
    down: w("Bearish engulfing candle", "After a rise, a falling day covered the whole rising day before it.", "A close above the two days' highest price") },
  { id: "hammer", group: "candle", lasts: 3, test: (p, i) => { const b = p.bars[i], size = Math.abs(body(b)), top = Math.max(b.open, b.close), bottom = Math.min(b.open, b.close); return fell(p, i) && size > 0 && bottom - b.low >= 2 * size && b.high - top <= 0.3 * size ? { undo: b.low, shape: [lowAt(p, i)] } : null; },
    up: w("Hammer candle", "After a fall, it dropped far during the day and was bought back near the top.", "A close below that day's lowest price"),
    down: w("Shooting star candle", "After a rise, it climbed far during the day and was sold back near the bottom.", "A close above that day's highest price") },
  { id: "star", group: "candle", lasts: 3, test: (p, i) => { const [a, b, x] = [p.bars[i - 2], p.bars[i - 1], p.bars[i]]; return fell(p, i - 1) && change(a.open, a.close) <= -0.015 && Math.abs(body(b)) <= 0.3 * -body(a) && Math.max(b.open, b.close) <= a.close + 0.1 * -body(a) && body(x) > 0 && x.close >= (a.open + a.close) / 2 ? { undo: Math.min(a.low, b.low, x.low), shape: [closeAt(p, i - 2), lowAt(p, i - 1), closeAt(p, i)] } : null; },
    up: w("Morning star candles", "A long fall, a day of doubt, then a rise that wins back at least half of the fall.", "A close below the three days' lowest price"),
    down: w("Evening star candles", "A long rise, a day of doubt, then a fall that takes back at least half of the rise.", "A close above the three days' highest price") },
];

export interface Rule extends Words { id: string; side: Side; group: Group; state: boolean; /** Trading days an event stays news. */ lasts: number; test: Test; gone?: (p: Prepared, i: number) => boolean }
export const RULES: Rule[] = PAIRS.flatMap(({ id, group, state = false, lasts, test, gone, up, down }) =>
  ([["up", up], ["down", down]] as const).map(([side, words]) => ({ ...words, id: `${id}-${side}`, side, group, state, lasts, test, gone })));
export const ruleOf = (id: string) => RULES.find((r) => r.id === id);

/** A full year must lie before the first day that is judged. */
export const FIRST = YEAR;
/** The same event again within this many days is the same one. */
export const APART = 20;

/** Every day a rule is on. For an event, only the first of a cluster. `p` is already turned to the rule's side. */
export function daysOn(rule: Rule, p: Prepared): { index: number; found: Found }[] {
  const days: { index: number; found: Found }[] = [];
  for (let index = FIRST; index < p.bars.length; index++) {
    if (!rule.state && days.length && index - days[days.length - 1].index < APART) continue;
    const found = rule.test(p, index);
    if (found) days.push({ index, found });
  }
  return days;
}
