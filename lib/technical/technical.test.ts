import assert from "node:assert/strict";
import { test } from "node:test";
import { rsi } from "@/lib/picks/technicals";
import { aligned, analyse, both, finished, verdictAt } from "./analyse";
import record from "./record.json";
import { daysOn, FIRST, flipped, prepare, RULES, ruleOf, type Bar } from "./rules";
import { highestBefore, rsiLine } from "./series";

/** Weekdays from the first of January 2024. */
function barsOf(closes: number[], more: (i: number) => Partial<Bar> = () => ({})): Bar[] {
  const day = new Date("2024-01-01T00:00:00Z");
  return closes.map((close, i) => {
    while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
    const date = day.toISOString().slice(0, 10);
    day.setUTCDate(day.getUTCDate() + 1);
    const open = closes[Math.max(0, i - 1)];
    return { date, open, high: Math.max(open, close) * 1.002, low: Math.min(open, close) * 0.998, close, volume: 1000, ...more(i) };
  });
}
/** Straight lines from one corner to the next. */
const path = (...corners: [days: number, to: number][]) => { let at = corners[0][1]; return corners.flatMap(([days, to]) => { const from = at; at = to; return Array.from({ length: days }, (_, i) => from + ((to - from) * (i + 1)) / days); }); };
/** A mirror image that stays above zero, for prices up to 200. */
const upsideDown = (bars: Bar[]): Bar[] => bars.map((b) => ({ ...b, open: 250 - b.open, high: 250 - b.low, low: 250 - b.high, close: 250 - b.close }));
const firing = (bars: Bar[]) => analyse(bars, null).signals.filter((s) => s.on).map((s) => s.id);
const noisy = (days: number, seed = 7) => { let s = seed; let v = 200; return Array.from({ length: days }, () => { s = (s * 16807) % 2147483647; return (v *= 1 + (s / 2147483647 - 0.5) * 0.04); }); };

test("RSI is the one Ready to Buy shows, on the last day and on any before it", () => {
  const closes = noisy(400);
  for (const end of [20, 150, 400]) assert.ok(Math.abs(rsiLine(closes)[end - 1] - rsi(closes.slice(0, end))!) < 1e-9);
});

test("the highest before a day leaves that day out", () => {
  const values = noisy(300);
  const line = highestBefore(values, 50);
  assert.ok(Number.isNaN(line[49]));
  for (const i of [50, 51, 120, 299]) assert.equal(line[i], Math.max(...values.slice(i - 50, i)));
});

test("a steady rise is an uptrend near its high, and its mirror image the opposite", () => {
  const rise = barsOf(path([320, 100], [320, 200]));
  const up = analyse(rise, null);
  assert.equal(up.verdict, "bullish"); // no Nifty and no falling day, so nothing makes it "very"
  assert.ok(firing(rise).includes("trend-up") && firing(rise).includes("near-high-up"));
  const fall = analyse(upsideDown(rise), null);
  assert.equal(fall.verdict, "bearish");
  assert.ok(fall.signals.find((s) => s.id === "trend-down")!.on);
  assert.ok(!fall.signals.find((s) => s.id === "trend-up")!.on);
});

test("no rule sees the future: what it said on a day does not change when more days are added", () => {
  const bars = barsOf(noisy(620), (i) => ({ volume: 1000 + ((i * 7919) % 2500) }));
  const cut = 480;
  const [whole, part] = [both(bars, null), both(bars.slice(0, cut), null)];
  for (const rule of RULES) assert.deepEqual(daysOn(rule, whole[rule.side]).filter((d) => d.index < cut), daysOn(rule, part[rule.side]), rule.id);
  for (const i of [300, cut - 1]) assert.deepEqual(verdictAt(whole, i), verdictAt(part, i));
});

test("turning the prices twice gives them back", () => {
  const bars = barsOf(noisy(30));
  assert.deepEqual(flipped(flipped(bars)), bars);
});

test("a double bottom shows once the top between the lows is passed, and goes when the second low breaks", () => {
  const before: [number, number][] = [[260, 150], [20, 100], [20, 120], [20, 101]];
  const shape = path(...before, [22, 124]);
  const found = analyse(barsOf(shape), null).signals.find((s) => s.id === "double-up")!;
  assert.ok(found.on);
  assert.equal(found.shape.length, 4);
  assert.ok(found.undo! > 99 && found.undo! < 102);
  assert.ok(!firing(barsOf(path(...before, [10, 110]))).includes("double-up"), "not before the top is passed");
  assert.ok(!firing(barsOf([...shape, 95])).includes("double-up"), "undone");
  assert.ok(firing(upsideDown(barsOf(shape))).includes("double-down"));
});

test("a level breaks only on heavy volume", () => {
  const closes = path([260, 100], [15, 120], [15, 105], [15, 120], [15, 105], [14, 119], [1, 124]);
  const last = closes.length - 1;
  const heavy = barsOf(closes, (i) => ({ volume: i === last ? 2000 : 1000 }));
  assert.ok(firing(heavy).includes("level-up"));
  assert.ok(!firing(barsOf(closes)).includes("level-up"));
});

test("a new listing gets its chart and no verdict", () => {
  const young = analyse(barsOf(noisy(FIRST)), null);
  assert.deepEqual([young.enough, young.verdict, young.signals.length], [false, null, 0]);
  assert.equal(analyse([], null).price, null);
});

test("a day still trading is not judged", () => {
  const bars = [{ date: "2026-12-31" }, { date: "2027-01-01" }];
  // 1 January 2027 is a Friday: 11:00 and then 16:30 in India.
  assert.equal(finished(bars, Date.parse("2027-01-01T05:30:00Z")).length, 1);
  assert.equal(finished(bars, Date.parse("2027-01-01T11:00:00Z")).length, 2);
});

test("the Nifty is read on the share's own days", () => {
  const days = ["2026-01-01", "2026-01-02", "2026-01-05"].map((date) => ({ date }));
  assert.deepEqual(aligned(days, [{ date: "2026-01-02", close: 10 }, { date: "2026-01-03", close: 11 }]), [null, 10, 11]);
});

test("beating the Nifty counts the same way up and down", () => {
  const bars = barsOf(path([320, 100], [320, 200]));
  const flat = bars.map((b) => ({ date: b.date, close: 100 }));
  const on = (b: Bar[]) => analyse(b, flat).signals.filter((s) => s.on).map((s) => s.id);
  assert.ok(on(bars).includes("nifty-up"));
  const fall = on(upsideDown(bars));
  assert.ok(fall.includes("nifty-down") && !fall.includes("nifty-up"));
});

test("every rule and verdict has a measured record, and none tells anyone what to do", () => {
  const known = record.signals as Record<string, { times: number }>;
  for (const rule of RULES) {
    assert.ok(known[rule.id]?.times > 0, rule.id);
    assert.doesNotMatch(`${rule.name} ${rule.about} ${rule.undo}`, /\b(buy|sell|target|stop.?loss)\b/i, rule.id);
  }
  for (const v of ["very-bullish", "bullish", "neutral", "bearish", "very-bearish"]) assert.ok(known[`verdict:${v}`], v);
  assert.equal(new Set(RULES.map((r) => r.id)).size, RULES.length);
  assert.ok(ruleOf("trend-up") && prepare(barsOf(noisy(10))).s50.every(Number.isNaN));
});

test("a trend that breaks off for a few days is one time in the list, and is drawn from its last start", () => {
  // Two long rises with a deep fall between them; the second dips under its 50-day average for a few days.
  const bars = barsOf(path([320, 100], [200, 180], [200, 90], [260, 200], [5, 182], [60, 260]));
  const now = analyse(bars, null).signals.find((s) => s.id === "trend-up")!;
  assert.ok(now.on);
  assert.equal(now.before.length, 1);
  assert.equal(now.shape.length, 2);
  assert.equal(now.shape[0].date, now.date);
});

test("head and shoulders needs two sides of about the same length", () => {
  const before: [number, number][] = [[260, 160], [15, 110], [12, 125]];
  const even = path(...before, [12, 95], [12, 125], [12, 110], [14, 130]);
  assert.ok(firing(barsOf(even)).includes("shoulders-up"));
  const lopsided = path(...before, [12, 95], [60, 125], [20, 110], [14, 130]);
  assert.ok(!firing(barsOf(lopsided)).includes("shoulders-up"));
});
