/** From daily prices to what the Technical tab shows. No AI, no network, client-safe. */
import { levelsOf } from "@/lib/picks/technicals";
import { lastClose } from "@/lib/market-clock";
import { APART, BEATS_BY, BUYERS, buyersTimes, daysOn, FIRST, flipped, isHalfTrend, isNearHigh, isTrend, overNifty, prepare, RULES, volumeTimes, type Bar, type Prepared, type Rule, type Side, type Spot } from "./rules";

export type Verdict = "very-bullish" | "bullish" | "neutral" | "bearish" | "very-bearish";
export interface Factor { id: "trend" | "strength" | "momentum" | "volume"; label: string; /** -2 to 2; momentum and volume -1 to 1. */ points: number; sentence: string }
export interface Mark { date: string; price: number }
export interface Seen { date: string; /** The share's own move over the next 60 trading days, null while they are not over. */ later: number | null }
export interface SignalNow {
  id: string;
  on: boolean;
  /** Trading days since it came on, or since it was last seen. */
  ago: number | null;
  date: string | null;
  undo: number | null;
  shape: Mark[];
  /** Earlier times on this share, newest first. */
  before: Seen[];
}
export interface Level { price: number; touches: number }
export interface Technical {
  asOf: string | null;
  enough: boolean;
  price: number | null;
  verdict: Verdict | null;
  summary: string;
  factors: Factor[];
  signals: SignalNow[];
  /** Nearest first. */
  support: Level[];
  resistance: Level[];
}

export const HOLD = 60;
const SHOWN = 6;
const IST = 330 * 60_000;

/** Days whose close is final. A day still trading can turn any signal round, so none is judged on it. */
export const finished = <T extends { date: string }>(bars: T[], now: number): T[] => {
  const last = new Date(lastClose(now) + IST).toISOString().slice(0, 10);
  return bars.filter((b) => b.date <= last);
};

/** The index's close on each of the share's days, or the last one before it. Null before the index begins. */
export function aligned(bars: { date: string }[], index: { date: string; close: number }[]): (number | null)[] {
  let at = -1;
  return bars.map((b) => { while (at + 1 < index.length && index[at + 1].date <= b.date) at++; return at < 0 ? null : index[at].close; });
}

export interface Both { up: Prepared; down: Prepared }
export function both(bars: Bar[], nifty: (number | null)[] | null): Both {
  return { up: prepare(bars, nifty), down: prepare(flipped(bars), nifty) };
}

/** Trend and strength decide; volume on the same side makes it "very". Momentum is shown and never counted. */
export function verdictAt({ up, down }: Both, i: number): { verdict: Verdict; trend: number; strength: number; momentum: number; volume: number } {
  const side = (test: (p: Prepared) => boolean) => Number(test(up)) - Number(test(down));
  const trend = side((p) => isHalfTrend(p, i)) + side((p) => isTrend(p, i));
  const strength = side((p) => isNearHigh(p, i)) + side((p) => (overNifty(p, i) ?? 0) >= BEATS_BY);
  const momentum = side((p) => p.macd[i] > p.signal[i] && p.rsi[i] >= 50);
  const volume = side((p) => (buyersTimes(p, i) ?? 0) >= BUYERS);
  const core = trend + strength;
  const way = Math.sign(core);
  const very = Math.abs(core) >= 3 && trend === 2 * way && volume === way;
  const verdict: Verdict = Math.abs(core) < 2 ? "neutral" : way > 0 ? (very ? "very-bullish" : "bullish") : very ? "very-bearish" : "bearish";
  return { verdict, trend, strength, momentum, volume };
}

const percent = (v: number, digits = 0) => `${Math.abs(v * 100).toFixed(digits)}%`;

function factorsAt(two: Both, i: number): Factor[] {
  const { up: p } = two;
  const { trend, strength, momentum, volume } = verdictAt(two, i);
  const [close, s200, s50] = [p.close[i], p.s200[i], p.s50[i]];
  const way = (a: number, b: number) => (a >= b ? "above" : "below");
  const from = (a: number, b: number) => (Math.abs(a / b - 1) < 0.005 ? "level with" : `${percent(a / b - 1)} ${way(a, b)}`);
  const low = -two.down.yearHigh[i];
  const over = overNifty(p, i);
  const buyers = buyersTimes(p, i);
  const highs = close > p.yearHigh[i] ? "It is at a new 52-week high" : close < low ? "It is at a new 52-week low" : `It is ${percent(close / p.yearHigh[i] - 1)} below its 52-week high`;
  return [
    { id: "trend", label: "Trend", points: trend, sentence: `The price is ${from(close, s50)} its 50-day average and ${from(close, s200)} its 200-day one, which is ${s200 > p.s200[i - 20] ? "rising" : "falling"}.` },
    { id: "strength", label: "Strength", points: strength, sentence: over === null ? `${highs}.` : `${highs}, and did ${Math.abs(over * 100).toFixed(0)} points ${over >= 0 ? "better" : "worse"} than the Nifty over six months.` },
    { id: "volume", label: "Volume", points: volume, sentence: buyers === null ? "Volume is not known for enough days." : `In 50 days, ${buyers.toFixed(1)} times as many shares changed hands on rising days as on falling ones.` },
    { id: "momentum", label: "Momentum", points: momentum, sentence: `RSI is ${p.rsi[i].toFixed(0)} and MACD is ${way(p.macd[i], p.signal[i])} its signal line. Shown, but not counted in the verdict.` },
  ];
}

const SIDES = { "2": "a clear uptrend", "1": "a partial uptrend", "0": "no clear trend", "-1": "a partial downtrend", "-2": "a clear downtrend" } as Record<string, string>;
function summaryOf({ trend, strength, volume, verdict }: ReturnType<typeof verdictAt>): string {
  const way = verdict.endsWith("bullish") ? 1 : verdict.endsWith("bearish") ? -1 : 0;
  const strong = strength > 0 ? "stronger than most of the market" : strength < 0 ? "weaker than most of the market" : "neither strong nor weak against the market";
  const shares = !way ? "" : volume === way ? " Volume agrees." : volume === -way ? " Volume points the other way, so take care." : " Volume does not take a side.";
  return `The price is in ${SIDES[trend]} and is ${strong}.${shares}`;
}

/** What one rule says now and said before. `p` is turned to the rule's side. */
function signalNow(rule: Rule, p: Prepared): SignalNow {
  const last = p.bars.length - 1;
  const mark = (s: Spot): Mark => ({ date: p.bars[s.index].date, price: Math.round(Math.abs(s.price) * 100) / 100 });
  const days = daysOn(rule, p);
  // A state is listed by the day it began, an event by its day.
  const starts = rule.state ? days.filter((d, n) => !n || d.index - days[n - 1].index > 1) : days;

  let now = rule.state ? (days.at(-1)?.index === last ? days.at(-1)! : null) : null;
  if (!rule.state) {
    for (let index = last; index > last - rule.lasts && index >= FIRST && !now; index--) { const found = rule.test(p, index); if (found) now = { index, found }; }
    const { index, found } = now ?? { index: last, found: null };
    if (found && (rule.gone?.(p, last) || (found.undo !== null && p.close.slice(index + 1).some((c) => c < found.undo!)))) now = null;
  }
  const on = now !== null;
  const shown = now ?? starts.at(-1) ?? null;
  const began = rule.state && on ? starts.at(-1)!.index : shown?.index ?? null;
  // A state that broke off for a few days and came back is one time, not several.
  const times = rule.state ? days.filter((d, n) => !n || d.index - days[n - 1].index > APART) : days;
  const current = on ? (rule.state ? times.at(-1)!.index : began! - APART + 1) : Infinity;
  const earlier = times.filter((d) => d.index < current);
  const spots = shown?.found.shape ?? [];
  // A state is drawn from the day it began to now.
  const shape = rule.state && on && spots.length === 1 && began !== last ? [starts.at(-1)!.found.shape[0], ...spots] : spots;
  return {
    id: rule.id, on,
    ago: began === null ? null : last - began,
    date: began === null ? null : p.bars[began].date,
    undo: on && now!.found.undo !== null ? Math.round(Math.abs(now!.found.undo) * 100) / 100 : null,
    shape: shape.map(mark),
    before: earlier.slice(-SHOWN).reverse().map(({ index }) => ({
      date: p.bars[index].date,
      later: index + HOLD <= last ? Math.abs(p.close[index + HOLD] / p.close[index]) - 1 : null,
    })),
  };
}

const NOTHING: Omit<Technical, "asOf" | "price" | "support" | "resistance"> = {
  enough: false, verdict: null, factors: [], signals: [],
  summary: "It has under a year and a month of prices, too few to judge a trend. The chart and the tools work.",
};

/** `bars` are finished days, oldest first. `index` is the Nifty 50; without it, strength rests on the 52-week high alone. */
export function analyse(bars: Bar[], index: { date: string; close: number }[] | null): Technical {
  const last = bars.length - 1;
  const price = bars[last]?.close ?? null;
  const levels = price === null ? [] : levelsOf(bars).map((l) => ({ price: Math.round(l.price * 100) / 100, touches: l.touches }));
  const base = {
    asOf: bars[last]?.date ?? null, price,
    support: levels.filter((l) => l.price < price!).reverse().slice(0, 2),
    resistance: levels.filter((l) => l.price > price!).slice(0, 2),
  };
  // The 200-day average of a month ago, and a full year before today.
  if (bars.length < FIRST + 20) return { ...base, ...NOTHING };
  const two = both(bars, index?.length ? aligned(bars, index) : null);
  const at = verdictAt(two, last);
  const signals = RULES.map((rule) => signalNow(rule, two[rule.side as Side]));
  return { ...base, enough: true, verdict: at.verdict, summary: summaryOf(at), factors: factorsAt(two, last), signals };
}

export { volumeTimes };
