/**
 * Metrics from the last quarters and a year of daily prices, read again after every close. Pure and client-safe.
 * Yahoo leaves out a quarter now and then, so quarters are matched by their dates, never by their place in the list.
 */
import { rsi } from "./picks/technicals";
import type { PeerMetrics } from "./yfinance";

export interface QuarterRow { date: string; sales?: number | null; operatingProfit?: number | null; profit?: number | null }
export interface DayBar { date: string; close: number; volume?: number }
/** `strength` is what relative strength is ranked by. It never reaches a page. */
export type RecentMetrics = Partial<PeerMetrics> & { strength?: number };

type Num = number | null;
const num = (v: number | null | undefined): Num => (typeof v === "number" && Number.isFinite(v) ? v : null);
const minus = (a: Num, b: Num): Num => (a === null || b === null ? null : a - b);
const growth = (now: Num, before: Num): Num => (now === null || before === null || before <= 0 ? null : now / before - 1);
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const kept = (found: Record<string, Num>) => Object.fromEntries(Object.entries(found).filter(([, v]) => num(v) !== null)) as RecentMetrics;

const DAY_MS = 24 * 60 * 60 * 1000;
/** A quarter must be reported within 45 or 60 days, so a newest one older than this means Yahoo stopped sending them. */
const OLDEST_QUARTER_DAYS = 200;
/** Profit or loss ten times the sales: there were next to no sales, so a margin says nothing. */
const MOST_TIMES = 10;

/** The newest quarter, then each one before it; undefined where Yahoo has none. */
export function lastQuarters<T extends { date: string }>(rows: T[], count: number): (T | undefined)[] {
  const sorted = [...rows].sort((a, b) => b.date.localeCompare(a.date));
  const monthOf = (r: T) => { const d = new Date(r.date); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
  return Array.from({ length: count }, (_, i) => (i === 0 ? sorted[0] : sorted.find((r) => monthOf(r) === monthOf(sorted[0]) - 3 * i)));
}

/** `rate` turns the figures into rupees; null leaves money out and keeps the ratios. */
export function quarterMetrics(rows: QuarterRow[], { rate, now = Date.now() }: { rate: number | null; now?: number }): RecentMetrics {
  const quarters = lastQuarters(rows.filter((r) => num(r.profit) !== null), 5);
  const [q, before, , , yearAgo] = quarters;
  if (!q || now - Date.parse(q.date) > OLDEST_QUARTER_DAYS * DAY_MS) return {};
  const money = (v: number | null | undefined): Num => (rate === null || num(v) === null ? null : v! * rate);
  const ofSales = (v: number | null | undefined, r?: QuarterRow): Num => {
    const part = num(v) === null || !((num(r?.sales) ?? 0) > 0) ? null : v! / r!.sales!;
    return part !== null && Math.abs(part) > MOST_TIMES ? null : part;
  };
  /** Counted back from the newest quarter up to the first that did not rise. Unknown when a missing quarter comes first. */
  const rising = (read: (r?: QuarterRow) => number | null | undefined): Num => {
    for (let i = 0; i < 4; i++) {
      const step = minus(num(read(quarters[i])), num(read(quarters[i + 1])));
      if (step === null) return null;
      if (step <= 0) return i;
    }
    return 4;
  };
  const earlier = quarters.slice(1).map((r) => num(r?.profit));
  const usual = earlier.some((p) => p === null) ? null : mean(earlier as number[]);
  const lastFour = quarters.slice(0, 4).map((r) => num(r?.profit));
  return kept({
    quarterlySales: money(q.sales), salesPrecedingQuarter: money(before?.sales), salesYearAgoQuarter: money(yearAgo?.sales),
    quarterlyProfit: money(q.profit), profitPrecedingQuarter: money(before?.profit), profitYearAgoQuarter: money(yearAgo?.profit),
    quarterlyOperatingGrowth: growth(num(q.operatingProfit), num(yearAgo?.operatingProfit)),
    quarterlyOperatingMargin: ofSales(q.operatingProfit, q),
    quarterlyMarginChange1y: minus(ofSales(q.operatingProfit, q), ofSales(yearAgo?.operatingProfit, yearAgo)),
    quarterlyNetMargin: ofSales(q.profit, q),
    quarterlyProfitVsUsual: growth(num(q.profit), usual),
    risingSalesQuarters: rising((r) => r?.sales),
    risingProfitQuarters: rising((r) => r?.profit),
    profitableQuarters: lastFour.some((p) => p === null) ? null : lastFour.filter((p) => p! > 0).length,
  });
}

/** Trading days in a year, a week, and in the two averages traders watch. */
const YEAR = 250;
const WEEK = 5;
const SHORT = 50;
const LONG = 200;
/** One day cannot move a price this far; a split Yahoo did not apply can. */
const MOST_FALL = 0.55;
const MOST_RISE = 2;
/** The newest price must be about this fresh, and an older one about this near to the day asked for. */
const NEAR_MS = 10 * DAY_MS;

/** The exponential average on every day, starting from the first price. */
function smoothed(values: number[], days: number): number[] {
  const weight = 2 / (days + 1);
  let last = values[0];
  return values.map((v) => (last += weight * (v - last)));
}

/** From about 14 months of daily bars, oldest first, without a day that is still trading. `nifty1y` is the index's own year. */
export function trendMetrics(bars: DayBar[], { nifty1y = null, now = Date.now() }: { nifty1y?: number | null; now?: number } = {}): RecentMetrics {
  const last = bars.at(-1);
  if (!last || now - Date.parse(last.date) > NEAR_MS) return {};
  if (bars.some((b, i) => i > 0 && (b.close < MOST_FALL * bars[i - 1].close || b.close > MOST_RISE * bars[i - 1].close))) return {};

  const closes = bars.map((b) => b.close);
  const since = (days: number): Num => {
    const day = Date.parse(last.date) - days * DAY_MS;
    const then = bars.findLast((b) => Date.parse(b.date) <= day);
    return then && day - Date.parse(then.date) <= NEAR_MS ? last.close / then.close - 1 : null;
  };
  const [week, month, quarter, half, nineMonths, year] = [7, 30, 91, 182, 273, 365].map(since);

  const [quick, slow] = [smoothed(closes, 12), smoothed(closes, 26)];
  const macdLine = quick.map((v, i) => v - slow[i]);
  const enough = closes.length >= LONG;

  const moves = closes.slice(-YEAR - 1).flatMap((c, i, all) => (i ? [Math.log(c / all[i - 1])] : []));
  const usual = mean(moves);
  const volatility = moves.length < YEAR * 0.8 ? null : Math.sqrt(mean(moves.map((m) => (m - usual) ** 2)) * YEAR);

  let peak = 0;
  let fall = 0;
  for (const close of closes.slice(-YEAR)) {
    peak = Math.max(peak, close);
    fall = Math.min(fall, close / peak - 1);
  }

  const volumes = bars.map((b) => num(b.volume)).filter((v) => v !== null);
  const volumeOf = (days: number): Num => (volumes.length < days * 0.8 ? null : mean(volumes.slice(-days)));
  const [volumeWeek, volumeYear] = [volumeOf(WEEK), volumeOf(YEAR)];

  // How many trading days ago the 50-day average last went over (or under) the 200-day one, as far back as the bars go.
  const average = (end: number, days: number) => mean(closes.slice(end - days, end));
  const over = (end: number) => average(end, SHORT) > average(end, LONG);
  let sinceCross: Num = null;
  const isOver = enough && over(closes.length);
  for (let back = 1; closes.length - back >= LONG; back++) {
    if (over(closes.length - back) !== isOver) { sinceCross = back - 1; break; }
  }

  return kept({
    return1w: week, return1m: month, return3m: quarter, return6m: half,
    rsi: rsi(closes),
    macd: enough ? macdLine.at(-1)! : null,
    macdSignal: enough ? smoothed(macdLine, 9).at(-1)! : null,
    volatility1y: volatility,
    biggestFall1y: closes.length < YEAR * 0.8 ? null : fall,
    beatNifty1y: minus(year, nifty1y),
    volumeWeek, volumeYear,
    volumeSurge: volumeWeek === null || !volumeYear ? null : volumeWeek / volumeYear,
    sinceGoldenCross: isOver ? sinceCross : null,
    sinceDeathCross: isOver ? null : sinceCross,
    // The last three months count double, as in the best-known version of this rating.
    strength: [quarter, half, nineMonths, year].some((v) => v === null) ? null : 0.4 * quarter! + 0.2 * (half! + nineMonths! + year!),
  });
}

/** An index's move over a year. */
export function yearMove(bars: DayBar[]): Num {
  const last = bars.at(-1);
  const then = last && bars.findLast((b) => Date.parse(b.date) <= Date.parse(last.date) - 365 * DAY_MS);
  return then ? last.close / then.close - 1 : null;
}
