/** Which figures are kept of every company for every trading day, and how they are shown. Client-safe. */
import { getPeerColumn, toChartValue } from "./peer-columns";

/** Mostly what nobody can look up later: what the market paid, what analysts expected and who held the shares on that day. Columns of `DailyFigure`; a new one starts empty. */
export const DAILY_KEYS = [
  "price", "marketCap", "peRatio", "priceToBook", "evToEbitda", "dividendYield",
  "trailingEps", "forwardEps", "targetPrice", "analysts",
  "roe", "roce", "debtToEquity", "revenueGrowth", "earningsGrowth",
  "insiderHolding", "institutionHolding",
] as const;
export type DailyKey = (typeof DAILY_KEYS)[number];

export interface DayRow {
  day: Date;
  settled: boolean;
  values: Partial<Record<DailyKey, number | null>>;
}

export interface DailyRecord {
  /** Oldest first, "2027-01-01". A day the app was not running is missing. */
  days: string[];
  /** The newest day was saved before its close, and will be replaced. */
  open: boolean;
  /** One value a day in the units people read, for each figure the company ever had. */
  figures: Partial<Record<DailyKey, (number | null)[]>>;
}

export function recordOf(rows: DayRow[]): DailyRecord {
  const sorted = [...rows].sort((a, b) => a.day.getTime() - b.day.getTime());
  const figures: DailyRecord["figures"] = {};
  for (const key of DAILY_KEYS) {
    const column = getPeerColumn(key)!;
    const values = sorted.map((row) => toChartValue(column, row.values[key]));
    if (values.some((v) => v !== null)) figures[key] = values;
  }
  return { days: sorted.map((r) => r.day.toISOString().slice(0, 10)), open: sorted.length > 0 && !sorted.at(-1)!.settled, figures };
}
