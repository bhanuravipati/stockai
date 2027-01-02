import type { PriceBar, Series, Signal, Technicals, Timeframe } from "./types";

const MIN_HISTORY = 200;
const DAY_SERIES_LIMIT = 250;
const WEEK_SERIES_LIMIT = 156;
const LEVEL_WINDOW = 250;
const SWING_SIDE = 5;
const LEVEL_BAND = 1.02;
const WEEKLY_SLOPE_LAG = 4;

const SERIES_NAMES: Record<Timeframe, string[]> = {
  day: ["20-day", "50-day", "200-day"],
  week: ["10-week", "40-week"],
  month: ["10-month"],
};

const fmt = (n: number, digits = 1) => n.toFixed(digits);
const pctDiff = (value: number, base: number) => ((value - base) / base) * 100;

export function mondayKey(dateStr: string): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const offset = (utc.getUTCDay() + 6) % 7;
  utc.setUTCDate(utc.getUTCDate() - offset);
  return utc.toISOString().slice(0, 10);
}

export function monthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

function utcIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function resample(daily: PriceBar[], keyOf: (dateStr: string) => string): PriceBar[] {
  const bars: PriceBar[] = [];
  let currentKey: string | null = null;
  let current: PriceBar | null = null;

  for (const bar of daily) {
    const key = keyOf(bar.date);
    if (key !== currentKey) {
      if (current) bars.push(current);
      currentKey = key;
      current = {
        date: bar.date,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
      };
    } else if (current) {
      current.date = bar.date;
      if (bar.high > current.high) current.high = bar.high;
      if (bar.low < current.low) current.low = bar.low;
      current.close = bar.close;
      current.volume += bar.volume;
    }
  }
  if (current) bars.push(current);
  return bars;
}

function dropUnfinishedWeek(weekly: PriceBar[], today: Date): PriceBar[] {
  const todayIso = utcIsoDate(today);
  const dow = today.getUTCDay();
  const isWeekday = dow >= 1 && dow <= 5;
  if (!isWeekday) return weekly;
  const currentWeek = mondayKey(todayIso);
  return weekly.filter((bar) => mondayKey(bar.date) !== currentWeek);
}

function dropUnfinishedMonth(monthly: PriceBar[], today: Date): PriceBar[] {
  const currentMonth = monthKey(utcIsoDate(today));
  return monthly.filter((bar) => monthKey(bar.date) !== currentMonth);
}

function simpleMovingAverage(values: number[], window: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (window <= 0 || values.length < window) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= window) sum -= values[i - window];
    if (i >= window - 1) out[i] = sum / window;
  }
  return out;
}

function buildSeries(
  bars: PriceBar[],
  timeframe: Timeframe,
  windows: number[],
  limit?: number
): Series {
  const closes = bars.map((b) => b.close);
  const avgs = windows.map((w) => simpleMovingAverage(closes, w));
  const points = bars.map((bar, i) => ({
    date: bar.date,
    close: bar.close,
    averages: avgs.map((arr) => arr[i]),
  }));
  return {
    names: [...SERIES_NAMES[timeframe]],
    points: limit === undefined ? points : points.slice(-limit),
  };
}

/** Wilder's RSI over `closes`. Returns null when fewer than `period + 1` closes exist. */
export function rsi(closes: number[], period = 14): number | null {
  if (period < 1 || closes.length < period + 1) return null;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gainSum += diff;
    else if (diff < 0) lossSum -= diff;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgGain === 0 && avgLoss === 0) return 50;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

/** Prices where the share turned at least twice in the last year, lowest first. */
export function levelsOf(daily: PriceBar[]): { price: number; touches: number }[] {
  const window = daily.slice(-LEVEL_WINDOW);
  const swings: number[] = [];

  for (let i = SWING_SIDE; i < window.length - SWING_SIDE; i++) {
    const bar = window[i];
    let isLow = true;
    let isHigh = true;

    for (let j = i - SWING_SIDE; j < i; j++) {
      if (!(bar.low < window[j].low)) isLow = false;
      if (!(bar.high > window[j].high)) isHigh = false;
    }
    for (let j = i + 1; j <= i + SWING_SIDE; j++) {
      if (!(bar.low <= window[j].low)) isLow = false;
      if (!(bar.high >= window[j].high)) isHigh = false;
    }

    if (isLow) swings.push(bar.low);
    if (isHigh) swings.push(bar.high);
  }

  swings.sort((a, b) => a - b);

  const levels: { price: number; touches: number }[] = [];
  let i = 0;
  while (i < swings.length) {
    const anchor = swings[i];
    const limit = anchor * LEVEL_BAND;
    let sum = anchor;
    let count = 1;
    i += 1;
    while (i < swings.length && swings[i] <= limit) {
      sum += swings[i];
      count += 1;
      i += 1;
    }
    if (count >= 2) levels.push({ price: sum / count, touches: count });
  }
  return levels;
}

function findLevels(
  daily: PriceBar[],
  lastClose: number
): { support: number | null; resistance: number | null } {

  let support: number | null = null;
  let resistance: number | null = null;
  for (const { price: level } of levelsOf(daily)) {
    if (level < lastClose) {
      if (support === null || level > support) support = level;
    } else if (level > lastClose) {
      if (resistance === null || level < resistance) resistance = level;
    }
  }

  return { support, resistance };
}

function bandPoints(pct: number, inner: number, outer: number): number {
  if (pct > outer) return 2;
  if (pct >= inner) return 1;
  if (pct >= -inner) return 0;
  if (pct >= -outer) return -1;
  return -2;
}

function buildSignals(params: {
  price: number;
  sma50: number | null;
  sma200: number | null;
  finishedWeekly: PriceBar[];
  finishedMonthly: PriceBar[];
  dailyRsi: number | null;
  support: number | null;
  resistance: number | null;
}): Signal[] {
  const { price, sma50, sma200, finishedWeekly, finishedMonthly, dailyRsi, support, resistance } =
    params;

  // 1. longTrend
  let longTrend: Signal;
  if (sma200 === null || sma200 === 0) {
    longTrend = {
      id: "longTrend",
      label: "Long trend",
      points: null,
      sentence: "Not enough daily history to compare with the 200-day average.",
    };
  } else {
    const pct = pctDiff(price, sma200);
    const direction = pct >= 0 ? "above" : "below";
    longTrend = {
      id: "longTrend",
      label: "Long trend",
      points: bandPoints(pct, 2, 10),
      sentence: `Price is ${fmt(Math.abs(pct))}% ${direction} its 200-day average.`,
    };
  }

  // 2. averageCross
  let averageCross: Signal;
  if (sma50 === null || sma200 === null || sma200 === 0) {
    averageCross = {
      id: "averageCross",
      label: "Average cross",
      points: null,
      sentence: "Not enough daily history to compare the 50-day and 200-day averages.",
    };
  } else {
    const pct = pctDiff(sma50, sma200);
    const direction = pct >= 0 ? "above" : "below";
    averageCross = {
      id: "averageCross",
      label: "Average cross",
      points: bandPoints(pct, 1, 5),
      sentence: `The 50-day average is ${fmt(Math.abs(pct))}% ${direction} the 200-day average.`,
    };
  }

  // 3. weeklyTrend
  let weeklyTrend: Signal;
  const weeklyCloses = finishedWeekly.map((b) => b.close);
  const w40 = simpleMovingAverage(weeklyCloses, 40);
  const lastW = w40.length - 1;
  const currW40 = lastW >= 0 ? w40[lastW] : null;
  const prevW40 = lastW >= WEEKLY_SLOPE_LAG ? w40[lastW - WEEKLY_SLOPE_LAG] : null;
  if (currW40 === null || prevW40 === null) {
    weeklyTrend = {
      id: "weeklyTrend",
      label: "Weekly trend",
      points: null,
      sentence: "Not enough completed weekly history to judge the 40-week trend.",
    };
  } else {
    const lastClose = weeklyCloses[lastW];
    const above = lastClose >= currW40;
    const rising = currW40 > prevW40;
    const falling = currW40 < prevW40;
    let points: number;
    let sentence: string;
    if (above && rising) {
      points = 2;
      sentence = "Last full week closed at or above a rising 40-week average.";
    } else if (above) {
      points = 1;
      sentence = falling
        ? "Last full week closed at or above a falling 40-week average."
        : "Last full week closed at or above a flat 40-week average.";
    } else if (falling) {
      points = -2;
      sentence = "Last full week closed below a falling 40-week average.";
    } else {
      points = -1;
      sentence = rising
        ? "Last full week closed below a rising 40-week average."
        : "Last full week closed below a flat 40-week average.";
    }
    weeklyTrend = { id: "weeklyTrend", label: "Weekly trend", points, sentence };
  }

  // 4. monthlyTrend
  let monthlyTrend: Signal;
  const monthlyCloses = finishedMonthly.map((b) => b.close);
  const m10 = simpleMovingAverage(monthlyCloses, 10);
  const currM10 = m10.length > 0 ? m10[m10.length - 1] : null;
  if (currM10 === null) {
    monthlyTrend = {
      id: "monthlyTrend",
      label: "Monthly trend",
      points: null,
      sentence: "Not enough completed monthly history to compare with the 10-month average.",
    };
  } else {
    const lastClose = monthlyCloses[monthlyCloses.length - 1];
    const above = lastClose >= currM10;
    monthlyTrend = {
      id: "monthlyTrend",
      label: "Monthly trend",
      points: above ? 1 : -1,
      sentence: above
        ? "Last full month closed at or above its 10-month average."
        : "Last full month closed below its 10-month average.",
    };
  }

  // 5. momentum (daily RSI)
  let momentum: Signal;
  if (dailyRsi === null) {
    momentum = {
      id: "momentum",
      label: "Momentum",
      points: null,
      sentence: "Not enough daily history to calculate RSI.",
    };
  } else if (dailyRsi > 70) {
    momentum = {
      id: "momentum",
      label: "Momentum",
      points: 0,
      sentence: `Daily RSI is ${fmt(dailyRsi)} — the share has risen fast, may pause.`,
    };
  } else if (dailyRsi >= 50) {
    momentum = {
      id: "momentum",
      label: "Momentum",
      points: 1,
      sentence: `Daily RSI is ${fmt(dailyRsi)}, showing steady upward momentum.`,
    };
  } else if (dailyRsi >= 40) {
    momentum = {
      id: "momentum",
      label: "Momentum",
      points: 0,
      sentence: `Daily RSI is ${fmt(dailyRsi)}, near the middle of its range.`,
    };
  } else if (dailyRsi >= 30) {
    momentum = {
      id: "momentum",
      label: "Momentum",
      points: -1,
      sentence: `Daily RSI is ${fmt(dailyRsi)}, showing soft recent momentum.`,
    };
  } else {
    momentum = {
      id: "momentum",
      label: "Momentum",
      points: -2,
      sentence: `Daily RSI is ${fmt(dailyRsi)}, sharply weaker after recent falls.`,
    };
  }

  // 6. room (distance to resistance vs distance to support)
  let room: Signal;
  if (support !== null && resistance !== null) {
    const ratio = (resistance - price) / (price - support);
    let points: number;
    if (ratio >= 3) points = 2;
    else if (ratio >= 1.5) points = 1;
    else if (ratio >= 0.75) points = 0;
    else if (ratio >= 0.4) points = -1;
    else points = -2;
    room = {
      id: "room",
      label: "Room to move",
      points,
      sentence: `Distance to resistance is ${fmt(ratio, 2)}x the distance to support.`,
    };
  } else if (support !== null) {
    room = {
      id: "room",
      label: "Room to move",
      points: 1,
      sentence: "Support sits below the price, with no clear resistance overhead.",
    };
  } else if (resistance !== null) {
    room = {
      id: "room",
      label: "Room to move",
      points: -1,
      sentence: "Resistance sits above the price, with no clear support below.",
    };
  } else {
    room = {
      id: "room",
      label: "Room to move",
      points: null,
      sentence: "No clear two-touch support or resistance level in the last 250 trading days.",
    };
  }

  return [longTrend, averageCross, weeklyTrend, monthlyTrend, momentum, room];
}

export function analyse(daily: PriceBar[], today: Date): Technicals {
  if (daily.length === 0) {
    return {
      enoughHistory: false,
      score: null,
      outlook: null,
      price: null,
      asOf: null,
      rsi: { daily: null, weekly: null },
      support: null,
      resistance: null,
      signals: [],
      series: {
        day: { names: [...SERIES_NAMES.day], points: [] },
        week: { names: [...SERIES_NAMES.week], points: [] },
        month: { names: [...SERIES_NAMES.month], points: [] },
      },
    };
  }

  const weekly = resample(daily, mondayKey);
  const monthly = resample(daily, monthKey);
  const finishedWeekly = dropUnfinishedWeek(weekly, today);
  const finishedMonthly = dropUnfinishedMonth(monthly, today);

  const daySeries = buildSeries(daily, "day", [20, 50, 200], DAY_SERIES_LIMIT);
  const weekSeries = buildSeries(weekly, "week", [10, 40], WEEK_SERIES_LIMIT);
  const monthSeries = buildSeries(monthly, "month", [10]);

  const last = daily[daily.length - 1];
  const price = last.close;
  const asOf = last.date;

  const dailyRsi = rsi(daily.map((b) => b.close));
  const weeklyRsi = rsi(finishedWeekly.map((b) => b.close));
  const { support, resistance } = findLevels(daily, price);

  if (daily.length < MIN_HISTORY) {
    return {
      enoughHistory: false,
      score: null,
      outlook: null,
      price,
      asOf,
      rsi: { daily: dailyRsi, weekly: weeklyRsi },
      support,
      resistance,
      signals: [],
      series: { day: daySeries, week: weekSeries, month: monthSeries },
    };
  }

  const lastDayAverages = daySeries.points[daySeries.points.length - 1].averages;
  const signals = buildSignals({
    price,
    sma50: lastDayAverages[1],
    sma200: lastDayAverages[2],
    finishedWeekly,
    finishedMonthly,
    dailyRsi,
    support,
    resistance,
  });

  const scored = signals.flatMap((s) => (s.points === null ? [] : [s.points]));
  const score =
    scored.length > 0
      ? Math.round(50 + 25 * (scored.reduce((a, b) => a + b, 0) / scored.length))
      : null;
  const outlook =
    score === null ? null : score >= 60 ? "bullish" : score <= 40 ? "bearish" : "neutral";

  return {
    enoughHistory: true,
    score,
    outlook,
    price,
    asOf,
    rsi: { daily: dailyRsi, weekly: weeklyRsi },
    support,
    resistance,
    signals,
    series: { day: daySeries, week: weekSeries, month: monthSeries },
  };
}
