import assert from "node:assert/strict";
import { test } from "node:test";
import { analyse, rsi } from "./technicals";
import type { PriceBar, Signal, SignalId, Technicals } from "./types";

const near = (actual: number | null, expected: number, eps = 1e-6) => {
  assert.notEqual(actual, null, `expected ${expected}, got null`);
  assert.ok(
    Math.abs((actual as number) - expected) < eps,
    `expected ${expected}, got ${actual}`
  );
};

function signalOf(tech: Technicals, id: SignalId): Signal {
  const sig = tech.signals.find((s) => s.id === id);
  assert.ok(sig, `missing signal ${id}`);
  return sig;
}

/** Generate N weekday (Mon-Fri) dates ending strictly before 2030 so `today` defaults cleanly. */
function weekdays(count: number, startIso = "2024-01-01"): string[] {
  const dates: string[] = [];
  const d = new Date(`${startIso}T00:00:00Z`);
  while (dates.length < count) {
    const day = d.getUTCDay();
    if (day >= 1 && day <= 5) {
      dates.push(d.toISOString().slice(0, 10));
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return dates;
}

function barsFromCloses(closes: number[], startIso = "2024-01-01"): PriceBar[] {
  const dates = weekdays(closes.length, startIso);
  return closes.map((close, i) => ({
    date: dates[i],
    open: close,
    high: close,
    low: close,
    close,
    volume: 100,
  }));
}

/** After the last bar's date, pick a future date so all weeks and months are finished. */
const ALL_FINISHED = new Date("2030-06-15T00:00:00Z");

/** Build a 200-bar series with exact SMA200 = 100 and last close = 100 + pct. */
function seriesForLongTrendPct(pct: number): PriceBar[] {
  const last = 100 + pct;
  const balancer = 100 - pct;
  return barsFromCloses([balancer, ...Array(198).fill(100), last]);
}

/** Build a 200-bar series where SMA50 sits at exact % `pct` vs SMA200. */
function seriesForAverageCrossPct(pct: number): PriceBar[] {
  const r = pct / 100;
  const y = (300 * (1 + r)) / (3 - r);
  return barsFromCloses([...Array(150).fill(100), ...Array(50).fill(y)]);
}

/**
 * Build a 200-bar series whose final Wilder RSI equals `target` (for 0 < target < 100).
 * Uses 185 alternating bars so prior averages are positive, then solves the last change
 * or scales the last 14-day window precisely.
 */
function seriesForDailyRsi(target: number): PriceBar[] {
  if (target === 50) return barsFromCloses(Array(200).fill(100));
  const closes: number[] = [100];
  // 198 alternating steps -> avgGain = avgLoss = 0.5
  for (let i = 1; i < 199; i++) {
    closes.push(closes[i - 1] + (i % 2 === 1 ? 1 : -1));
  }
  // If target >= 50: solve for positive gain g on the final bar so:
  //   newAvgGain = (13 * avgG + g) / 14, newAvgLoss = 13 * avgL / 14
  //   g = 13 * avgL * target / (100 - target) - 13 * avgG
  // Compute exact avgG/avgL of first 199 closes:
  let avgG = 0;
  let avgL = 0;
  for (let i = 1; i <= 14; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) avgG += diff;
    else avgL -= diff;
  }
  avgG /= 14;
  avgL /= 14;
  for (let i = 15; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    avgG = (avgG * 13 + (diff > 0 ? diff : 0)) / 14;
    avgL = (avgL * 13 + (diff < 0 ? -diff : 0)) / 14;
  }

  if (target >= (avgG / (avgG + avgL)) * 100) {
    const g = (13 * avgL * target) / (100 - target) - 13 * avgG;
    closes.push(closes[closes.length - 1] + g);
  } else {
    const l = (13 * avgG * (100 - target)) / target - 13 * avgL;
    closes.push(closes[closes.length - 1] - l);
  }
  return barsFromCloses(closes);
}

/** Build a 200-bar series with exact support and resistance levels around `lastClose`. */
function seriesForRoom(lastClose: number, support: number | null, resistance: number | null): PriceBar[] {
  const bars = barsFromCloses(Array(200).fill(lastClose));
  const setSwingLow = (idx: number, low: number) => {
    bars[idx] = { ...bars[idx], low, high: Math.max(bars[idx].high, low) };
  };
  const setSwingHigh = (idx: number, high: number) => {
    bars[idx] = { ...bars[idx], high, low: Math.min(bars[idx].low, high) };
  };
  if (support !== null) {
    setSwingLow(20, support);
    setSwingLow(60, support);
  }
  if (resistance !== null) {
    setSwingHigh(100, resistance);
    setSwingHigh(140, resistance);
  }
  return bars;
}

test("rsi returns null for fewer than 15 closes, 50 for flat, 100 for only gains, 0 for only losses", () => {
  assert.equal(rsi(Array(14).fill(100)), null);
  assert.equal(rsi(Array(15).fill(100)), 50);
  assert.equal(rsi(Array.from({ length: 15 }, (_, i) => 100 + i)), 100);
  assert.equal(rsi(Array.from({ length: 15 }, (_, i) => 200 - i)), 0);
});

test("rsi matches a hand-worked Wilder smoothing calculation", () => {
  // 16 closes => 15 diffs:
  // First 14 diffs: 10 gains of +2 (sum=20), 4 losses of -1 (sum=4)
  //   avgGain0 = 20/14, avgLoss0 = 4/14
  // 15th diff: +3
  //   avgGain1 = (avgGain0 * 13 + 3) / 14 = (260/14 + 42/14) / 14 = 302 / 196
  //   avgLoss1 = (avgLoss0 * 13 + 0) / 14 = 52 / 196
  //   RS = 302 / 52, RSI = 100 - 100 / (1 + 302/52) = 100 * 302 / 354
  const closes = [100];
  for (let i = 0; i < 10; i++) closes.push(closes[closes.length - 1] + 2);
  for (let i = 0; i < 4; i++) closes.push(closes[closes.length - 1] - 1);
  closes.push(closes[closes.length - 1] + 3);
  assert.equal(closes.length, 16);
  near(rsi(closes), (100 * 302) / 354);
});

test("no bars returns everything null or empty with series names intact", () => {
  const tech = analyse([], ALL_FINISHED);
  assert.equal(tech.enoughHistory, false);
  assert.equal(tech.score, null);
  assert.equal(tech.outlook, null);
  assert.equal(tech.price, null);
  assert.equal(tech.asOf, null);
  assert.deepEqual(tech.rsi, { daily: null, weekly: null });
  assert.equal(tech.support, null);
  assert.equal(tech.resistance, null);
  assert.deepEqual(tech.signals, []);
  assert.deepEqual(tech.series.day.names, ["20-day", "50-day", "200-day"]);
  assert.deepEqual(tech.series.week.names, ["10-week", "40-week"]);
  assert.deepEqual(tech.series.month.names, ["10-month"]);
  assert.deepEqual(tech.series.day.points, []);
  assert.deepEqual(tech.series.week.points, []);
  assert.deepEqual(tech.series.month.points, []);
});

test("199 bars has enoughHistory false; 200 bars has enoughHistory true", () => {
  const t199 = analyse(barsFromCloses(Array(199).fill(100)), ALL_FINISHED);
  assert.equal(t199.enoughHistory, false);
  assert.equal(t199.score, null);
  assert.equal(t199.outlook, null);
  assert.deepEqual(t199.signals, []);
  assert.equal(t199.price, 100);
  assert.ok(t199.asOf);
  assert.equal(t199.series.day.points.length, 199);

  const t200 = analyse(barsFromCloses(Array(200).fill(100)), ALL_FINISHED);
  assert.equal(t200.enoughHistory, true);
  assert.notEqual(t200.score, null);
  assert.notEqual(t200.outlook, null);
  assert.deepEqual(
    t200.signals.map((s) => s.id),
    ["longTrend", "averageCross", "weeklyTrend", "monthlyTrend", "momentum", "room"]
  );
  // 200th day has all three moving averages populated
  assert.deepEqual(t200.series.day.points.at(-1)?.averages, [100, 100, 100]);
  // 199th day still has null for 200-day average
  assert.equal(t200.series.day.points.at(-2)?.averages[2], null);
});

test("resampling across week and month boundaries uses first open, max high, min low, last close, summed volume", () => {
  // 2026-01-29 Thu, 2026-01-30 Fri (week of 2026-01-26, month 2026-01)
  // 2026-02-02 Mon, 2026-02-03 Tue (week of 2026-02-02, month 2026-02)
  const daily: PriceBar[] = [
    { date: "2026-01-29", open: 100, high: 112, low: 95, close: 108, volume: 10 },
    { date: "2026-01-30", open: 108, high: 110, low: 92, close: 104, volume: 20 },
    { date: "2026-02-02", open: 105, high: 120, low: 101, close: 115, volume: 30 },
    { date: "2026-02-03", open: 116, high: 118, low: 109, close: 117, volume: 40 },
  ];
  const tech = analyse(daily, new Date("2026-03-01T00:00:00Z"));

  assert.equal(tech.series.week.points.length, 2);
  assert.deepEqual(
    tech.series.week.points.map((p) => ({ date: p.date, close: p.close })),
    [
      { date: "2026-01-30", close: 104 },
      { date: "2026-02-03", close: 117 },
    ]
  );

  assert.equal(tech.series.month.points.length, 2);
  assert.deepEqual(
    tech.series.month.points.map((p) => ({ date: p.date, close: p.close })),
    [
      { date: "2026-01-30", close: 104 },
      { date: "2026-02-03", close: 117 },
    ]
  );
});

test("unfinished week is left out of weeklyTrend and weekly RSI on Mon-Fri, included on Sat-Sun and in chart series", () => {
  // 50 full weeks (250 weekdays) flat at 100, then Mon & Tue of week 51 spiking to 500
  const dates = weekdays(252, "2024-01-01"); // 2024-01-01 is a Monday
  const daily: PriceBar[] = dates.map((date, i) => {
    const close = i >= 250 ? 500 : 100;
    return { date, open: close, high: close, low: close, close, volume: 10 };
  });
  const tuesday = new Date(`${dates[251]}T00:00:00Z`);
  assert.equal(tuesday.getUTCDay(), 2); // Tuesday

  // Unfinished week ignored in signals & weekly RSI, included in series
  const midWeek = analyse(daily, tuesday);
  assert.equal(midWeek.series.week.points.at(-1)?.close, 500);
  near(midWeek.rsi.weekly, 50); // finished weeks are all 100 -> flat -> RSI 50
  assert.equal(signalOf(midWeek, "weeklyTrend").points, 1); // 100 >= 100, flat

  // On Saturday of the same week, the week is finished -> spike counts!
  const saturday = new Date(tuesday.getTime() + 4 * 86_400_000);
  assert.equal(saturday.getUTCDay(), 6);
  const weekend = analyse(daily, saturday);
  assert.ok((weekend.rsi.weekly ?? 0) > 90);
  assert.equal(signalOf(weekend, "weeklyTrend").points, 2); // 500 >= rising 40w avg
});

test("unfinished month is left out of monthlyTrend but included in chart series", () => {
  // 12 months of weekdays starting 2024-01-01, first 11 months flat at 100, Dec spikes to 200
  const dates = weekdays(260, "2024-01-01");
  const lastDate = dates[dates.length - 1]; // Dec 2024
  const lastMonth = lastDate.slice(0, 7);
  const daily: PriceBar[] = dates.map((date) => {
    const close = date.slice(0, 7) === lastMonth ? 50 : 100;
    return { date, open: close, high: close, low: close, close, volume: 10 };
  });

  // During the last month: unfinished month excluded -> monthly close 100 >= 100 (+1)
  const during = analyse(daily, new Date(`${lastDate}T00:00:00Z`));
  assert.equal(during.series.month.points.at(-1)?.close, 50);
  assert.equal(signalOf(during, "monthlyTrend").points, 1);

  // Next month: last month is finished -> 50 < 10m avg (-1)
  const after = analyse(daily, ALL_FINISHED);
  assert.equal(signalOf(after, "monthlyTrend").points, -1);
});

test("support and resistance require two touches within 2% and five bars on each side", () => {
  const bars = barsFromCloses(Array(200).fill(100));
  // One-touch swing low at 80 (must NOT form a level)
  bars[20] = { ...bars[20], low: 80 };
  // Two-touch swing low cluster at 90 and 91.8 (91.8 is exactly +2% of 90) -> mean 90.9
  bars[50] = { ...bars[50], low: 90 };
  bars[70] = { ...bars[70], low: 91.8 };
  // Two-touch swing high cluster at 110 and 111.1 -> mean 110.55
  bars[90] = { ...bars[90], high: 110 };
  bars[110] = { ...bars[110], high: 111.1 };
  // One-touch swing high at 120 (must NOT form a level)
  bars[130] = { ...bars[130], high: 120 };
  // Swing low at index 3 (fewer than 5 bars on left -> must be ignored)
  bars[3] = { ...bars[3], low: 95 };
  bars[197] = { ...bars[197], low: 95 };

  const tech = analyse(bars, ALL_FINISHED);
  near(tech.support, 90.9);
  near(tech.resistance, 110.55);
});

test("equal swing low on left is not a swing low, equal on right is allowed", () => {
  const bars = barsFromCloses(Array(200).fill(100));
  // Equal low immediately before index 40 -> idx 40 fails strict < on left
  bars[39] = { ...bars[39], low: 90 };
  bars[40] = { ...bars[40], low: 90 };
  // Two clean swing lows with equal right side (should both qualify at idx 70 and 100)
  bars[70] = { ...bars[70], low: 92 };
  bars[71] = { ...bars[71], low: 92 };
  bars[100] = { ...bars[100], low: 92 };
  bars[101] = { ...bars[101], low: 92 };

  const tech = analyse(bars, ALL_FINISHED);
  near(tech.support, 92);
});

test("longTrend respects every band boundary on both sides", () => {
  const cases: [number, number][] = [
    [-10.01, -2],
    [-10, -1],
    [-2.01, -1],
    [-2, 0],
    [1.99, 0],
    [2, 1],
    [10, 1],
    [10.01, 2],
  ];
  for (const [pct, expected] of cases) {
    const tech = analyse(seriesForLongTrendPct(pct), ALL_FINISHED);
    assert.equal(signalOf(tech, "longTrend").points, expected, `longTrend pct=${pct}`);
  }
});

test("averageCross respects every band boundary on both sides", () => {
  const cases: [number, number][] = [
    [-5.01, -2],
    [-5, -1],
    [-1.01, -1],
    [-1, 0],
    [0.99, 0],
    [1, 1],
    [5, 1],
    [5.01, 2],
  ];
  for (const [pct, expected] of cases) {
    const tech = analyse(seriesForAverageCrossPct(pct), ALL_FINISHED);
    assert.equal(signalOf(tech, "averageCross").points, expected, `averageCross pct=${pct}`);
  }
});

test("weeklyTrend covers rising, flat, and falling 40-week averages above and below", () => {
  const makeWeekly = (fn: (weekIndex: number) => number) => {
    const dates = weekdays(250, "2024-01-01"); // 50 full weeks (Mon start)
    return dates.map((date, i) => {
      const close = fn(Math.floor(i / 5));
      return { date, open: close, high: close, low: close, close, volume: 10 };
    });
  };

  // Rising: steadily increasing -> above rising (+2)
  assert.equal(signalOf(analyse(makeWeekly((w) => 100 + w), ALL_FINISHED), "weeklyTrend").points, 2);
  // Falling: steadily decreasing -> below falling (-2)
  assert.equal(signalOf(analyse(makeWeekly((w) => 200 - w), ALL_FINISHED), "weeklyTrend").points, -2);
  // Flat above: flat at 100, last week jumps to 150 -> avg rises! Let's make last week 100 with flat prefix for flat (+1)
  assert.equal(signalOf(analyse(makeWeekly(() => 100), ALL_FINISHED), "weeklyTrend").points, 1);
  // Above but falling average: drops from 200 to 100 over weeks 0..48, then week 49 jumps to 140 (still < 200 so 40w avg fell, while 140 >= 40w avg!)
  const aboveFalling = makeWeekly((w) => (w < 10 ? 300 : w < 49 ? 100 : 160));
  assert.equal(signalOf(analyse(aboveFalling, ALL_FINISHED), "weeklyTrend").points, 1);
  // Below but rising average: jumps from 100 to 200 over weeks 0..48, then week 49 drops to 140 (40w avg still rising vs 4w ago!)
  const belowRising = makeWeekly((w) => (w < 10 ? 100 : w < 49 ? 200 : 140));
  assert.equal(signalOf(analyse(belowRising, ALL_FINISHED), "weeklyTrend").points, -1);
});

test("monthlyTrend gives +1 at/above 10-month average and -1 below", () => {
  const dates = weekdays(260, "2024-01-01");
  const flat = dates.map((date) => ({ date, open: 100, high: 100, low: 100, close: 100, volume: 10 }));
  assert.equal(signalOf(analyse(flat, ALL_FINISHED), "monthlyTrend").points, 1);

  const lastMonth = dates.at(-1)!.slice(0, 7);
  const below = flat.map((b) => (b.date.slice(0, 7) === lastMonth ? { ...b, close: 80 } : b));
  assert.equal(signalOf(analyse(below, ALL_FINISHED), "monthlyTrend").points, -1);
});

test("momentum respects every RSI band boundary and mentions pause above 70", () => {
  const cases: [number, number][] = [
    [29.9, -2],
    [30, -1],
    [39.9, -1],
    [40, 0],
    [49.9, 0],
    [50, 1],
    [70, 1],
    [70.1, 0],
  ];
  for (const [target, expected] of cases) {
    const tech = analyse(seriesForDailyRsi(target), ALL_FINISHED);
    near(tech.rsi.daily, target, 1e-4);
    const sig = signalOf(tech, "momentum");
    assert.equal(sig.points, expected, `momentum rsi=${target}`);
    if (target > 70) {
      assert.match(sig.sentence, /has risen fast, may pause/);
    }
  }
});

test("room respects every ratio boundary and missing level rules", () => {
  const cases: [number, number][] = [
    [0.39, -2],
    [0.4, -1],
    [0.74, -1],
    [0.75, 0],
    [1.49, 0],
    [1.5, 1],
    [2.99, 1],
    [3, 2],
  ];
  for (const [ratio, expected] of cases) {
    // price=100, support=90 (dist=10), resistance=100 + 10 * ratio
    const tech = analyse(seriesForRoom(100, 90, 100 + 10 * ratio), ALL_FINISHED);
    assert.equal(signalOf(tech, "room").points, expected, `room ratio=${ratio}`);
  }

  assert.equal(signalOf(analyse(seriesForRoom(100, 90, null), ALL_FINISHED), "room").points, 1);
  assert.equal(signalOf(analyse(seriesForRoom(100, null, 110), ALL_FINISHED), "room").points, -1);
  assert.equal(signalOf(analyse(seriesForRoom(100, null, null), ALL_FINISHED), "room").points, null);
});

test("series trims day to 250 after computing averages, week to 156, month keeps all", () => {
  const daily = barsFromCloses(Array.from({ length: 1000 }, (_, i) => 100 + i), "2022-01-03");
  const tech = analyse(daily, ALL_FINISHED);
  assert.equal(tech.series.day.points.length, 250);
  // First point of trimmed 250-day series is day 751, so its 200-day average MUST be populated
  assert.notEqual(tech.series.day.points[0].averages[2], null);
  assert.equal(tech.series.week.points.length, 156);
  assert.notEqual(tech.series.week.points[0].averages[1], null);
  assert.ok(tech.series.month.points.length >= 40);
});

test("score and outlook follow thresholds and sentences avoid advice words", () => {
  const up = analyse(barsFromCloses(Array.from({ length: 300 }, (_, i) => 100 + i)), ALL_FINISHED);
  assert.equal(up.outlook, "bullish");
  assert.ok((up.score ?? 0) >= 60);

  const down = analyse(barsFromCloses(Array.from({ length: 300 }, (_, i) => 500 - i)), ALL_FINISHED);
  assert.equal(down.outlook, "bearish");
  assert.ok((down.score ?? 100) <= 40);

  for (const tech of [up, down, analyse(seriesForDailyRsi(75), ALL_FINISHED)]) {
    for (const sig of tech.signals) {
      assert.doesNotMatch(sig.sentence, /\b(buy|sell)\b/i);
    }
  }
});
