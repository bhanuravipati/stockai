import assert from "node:assert/strict";
import { test } from "node:test";
import { quarterMetrics, trendMetrics, yearMove, type DayBar } from "./recent-metrics";
import { quarterlyGrowth } from "./yfinance";

const now = Date.parse("2026-12-30");
const near = (got: number | undefined, want: number) => assert.ok(got !== undefined && Math.abs(got - want) < 1e-6, `${got} is not ${want}`);
const quarter = (date: string, sales: number, operatingProfit: number, profit: number) => ({ date, sales, operatingProfit, profit });
const five = [quarter("2025-09-30", 100, 10, -5), quarter("2025-12-31", 90, 12, 5), quarter("2026-03-31", 95, 14, 7), quarter("2026-06-30", 110, 20, 9), quarter("2026-09-30", 125, 25, 12)];

test("the latest quarter against the one before, the same one last year, and the usual one", () => {
  const m = quarterMetrics([...five].reverse(), { rate: 2, now });
  assert.deepEqual([m.quarterlySales, m.salesPrecedingQuarter, m.salesYearAgoQuarter], [250, 220, 200]);
  assert.deepEqual([m.quarterlyProfit, m.profitPrecedingQuarter, m.profitYearAgoQuarter], [24, 18, -10]);
  near(m.quarterlyOperatingGrowth, 1.5);
  near(m.quarterlyOperatingMargin, 0.2);
  near(m.quarterlyMarginChange1y, 0.1);
  near(m.quarterlyNetMargin, 0.096);
  near(m.quarterlyProfitVsUsual, 2);
  assert.deepEqual([m.risingSalesQuarters, m.risingProfitQuarters, m.profitableQuarters], [3, 4, 4]);
  assert.equal(quarterMetrics(five, { rate: null, now }).quarterlySales, undefined);
});

test("a quarter Yahoo left out is not replaced by the one before it", () => {
  const m = quarterMetrics(five.filter((q) => q.date !== "2026-06-30"), { rate: 1, now });
  assert.deepEqual([m.profitPrecedingQuarter, m.profitYearAgoQuarter, m.risingProfitQuarters, m.profitableQuarters, m.quarterlyProfitVsUsual], [undefined, -5, undefined, undefined, undefined]);
  const gap = quarterlyGrowth([{ date: "2026-03-31", periodType: "quarterly", netIncome: 5 }, { date: "2026-09-30", periodType: "quarterly", netIncome: 10 }]);
  assert.equal(gap.profitVarQoQ, null);
});

test("quarters from last year are not the latest ones", () => {
  assert.deepEqual(quarterMetrics([quarter("2026-03-31", 1, 1, 1)], { rate: 1, now }), {});
});

/** Every weekday up to 29 December 2026. */
const days = (count: number, close: (left: number) => number, volume = 100): DayBar[] => {
  const out: DayBar[] = [];
  for (let at = Date.parse("2026-12-29"); out.length < count; at -= 864e5) {
    if (![0, 6].includes(new Date(at).getUTCDay())) out.unshift({ date: new Date(at).toISOString().slice(0, 10), close: close(out.length), volume });
  }
  return out;
};

test("a price that never moves", () => {
  const m = trendMetrics(days(290, () => 50), { nifty1y: 0.1, now });
  assert.deepEqual([m.return1w, m.return6m, m.macd, m.volatility1y, m.biggestFall1y, m.volumeSurge, m.rsi], [0, 0, 0, 0, 0, 1, 50]);
  near(m.beatNifty1y, -0.1);
  assert.equal(m.sinceGoldenCross, undefined);
});

test("a price that starts to climb: the cross, momentum, and returns to the day", () => {
  const bars = days(290, (left) => (left < 40 ? 100 + (40 - left) : 100 + left * 0.01));
  const m = trendMetrics(bars, { now });
  near(m.return1w, 140 / 135 - 1);
  assert.ok(m.rsi! > 90 && m.macd! > m.macdSignal!);
  assert.equal(m.sinceDeathCross, undefined);
  // Checked the long way: the first day the 50-day average was above.
  const mean = (end: number, n: number) => bars.slice(end - n, end).reduce((t, b) => t + b.close, 0) / n;
  let end = bars.length;
  while (mean(end, 50) > mean(end, 200)) end--;
  assert.equal(m.sinceGoldenCross, bars.length - end - 1);
});

test("a fall, a busy week, and swings", () => {
  const bars = days(290, (left) => (left < 10 ? 80 : 100));
  bars.slice(-5).forEach((b) => { b.volume = 500; });
  const m = trendMetrics(bars, { now });
  near(m.biggestFall1y, -0.2);
  assert.equal(m.volumeWeek, 500);
  near(m.volumeSurge, 500 / ((245 * 100 + 5 * 500) / 250));
  assert.ok(m.volatility1y! > 0.2 && m.volatility1y! < 0.25);
});

test("a split Yahoo missed, an old price, or a new company gives nothing rather than something wrong", () => {
  assert.deepEqual(trendMetrics(days(290, (left) => (left < 30 ? 20 : 100)), { now }), {});
  assert.deepEqual(trendMetrics(days(290, () => 50), { now: now + 30 * 864e5 }), {});
  const young = trendMetrics(days(60, () => 50), { now });
  assert.deepEqual([young.return1m, young.return6m, young.macd, young.volatility1y, young.strength], [0, undefined, undefined, undefined, undefined]);
});

test("the index's year", () => near(yearMove(days(290, (left) => 110 - left * 0)) ?? undefined, 0));

test("next to no sales gives no margin, rather than one of thousands of percent", () => {
  const m = quarterMetrics([...five.slice(0, 4), quarter("2026-09-30", 0.01, -5, -5)], { rate: 1, now });
  assert.deepEqual([m.quarterlyOperatingMargin, m.quarterlyNetMargin, m.quarterlyMarginChange1y, m.quarterlyProfit], [undefined, undefined, undefined, -5]);
});
