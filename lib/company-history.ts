/** What a company was, year by year: for the 3D market's time machine, and its book value. Pure and client-safe. */
import type { MonthBar, YearRow } from "./company-metrics";

/**
 * One reported year, in ₹ Cr: the financial year (26 is April 2025 to March 2026), sales, profit, debt, owners' money and market value at its end.
 * Then its book value in ₹ for each of today's shares, so a bonus or split does not look like a fall. Rows saved before it was added lack it.
 */
export type YearFigures = [year: number, sales: number | null, profit: number | null, debt: number | null, equity: number | null, value: number | null, book?: number | null];
/** One old share became `times` new ones. */
export interface Split { date: string | Date; times: number }

const CRORE = 1e7;
const DAY_MS = 24 * 60 * 60 * 1000;
const MOST_YEARS = 5;
/** Yahoo gives about four years. Older ones we have read are kept up to this many. */
const MOST_KEPT = 10;
/** So many more shares, without the owners' money growing nearly as much, is a bonus or a split. */
const SPLIT = 1.45;
const NEARLY = 1.3;
/** In ₹ a share. Less is a shell that has not begun, and its growth would mean nothing. */
const LEAST_BOOK = 0.05;

const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const short = (v: number | null) => (v === null ? null : Number(v.toPrecision(5)));
const month = (at: number) => new Date(at).toISOString().slice(0, 7);

/** The Indian financial year most of these twelve months lie in. */
export function financialYear(end: Date): number {
  return new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 3, 1)).getUTCFullYear() % 100;
}

/**
 * Yahoo's old prices are as after every split, but its old share counts are only sometimes. A year's count is raised by a split Yahoo
 * tells of when that explains the counts. Otherwise it is raised when the next is far higher and no money came in for it: near enough
 * for a market value, but `sure` is then false from there back, as a book value would be a guess.
 */
function evenShares(years: { at: Date; shares: number | null; equity: number | null }[], today: number | null, splits: Split[]): { count: number | null; sure: boolean }[] {
  let times = 1;
  let sure = true;
  let [later, laterEquity, laterAt]: [number | null, number | null, number] = [today, null, Infinity];
  return [...years].reverse().map(({ at, shares, equity }) => {
    if (shares === null || shares <= 0) return { count: null, sure: false };
    const more = later === null ? 1 : later / shares;
    const money = laterEquity !== null && equity !== null && equity > 0 ? laterEquity / equity : 1;
    const known = splits.reduce((t, s) => { const day = new Date(s.date).getTime(); return day > at.getTime() && day <= laterAt && s.times > 0 ? t * s.times : t; }, 1);
    const left = more / known;
    // A bonus given with a split is often missing from what Yahoo tells: then more is left than was explained.
    if (Math.abs(Math.log(left)) < Math.abs(Math.log(more)) && !(left > SPLIT && left > money * NEARLY)) times *= known;
    else if (more > SPLIT && more > money * NEARLY) {
      times *= more / Math.max(1, money);
      if (laterEquity !== null) sure = false;
    } else if (more < 1 / SPLIT && more * NEARLY < money) sure = false;
    [later, laterEquity, laterAt] = [shares, equity, at.getTime()];
    return { count: shares * times, sure };
  }).reverse();
}

/** `rate` turns the statements into rupees; without it the money is not known. `shares` is how many there are today. */
export function yearlyHistory(rows: YearRow[], bars: MonthBar[], { rate, shares, splits = [] }: { rate: number | null; shares: number | null; splits?: Split[] }): YearFigures[] {
  if (rate === null) return [];
  const years = rows
    .map((r) => ({ at: new Date(r.date), sales: num(r.totalRevenue ?? r.operatingRevenue), profit: num(r.netIncome), debt: num(r.totalDebt), equity: num(r.stockholdersEquity), shares: num(r.ordinarySharesNumber) }))
    .filter((y) => y.sales !== null || y.profit !== null)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(-MOST_YEARS);
  const closes = new Map(bars.map((b) => [month(Date.parse(b.date) + DAY_MS), b.close]));
  const counts = evenShares(years, shares, splits);
  const money = (v: number | null) => short(v === null ? null : (v * rate) / CRORE);
  const book = (equity: number | null, count: number | null) => { const v = equity === null || count === null ? null : (equity * rate) / count; return v !== null && Math.abs(v) < LEAST_BOOK ? null : short(v); };
  const found = years.map((y, i): YearFigures => {
    const close = closes.get(month(y.at.getTime()));
    const { count, sure } = counts[i];
    return [
      financialYear(y.at), money(y.sales), money(y.profit), money(y.debt), money(y.equity),
      close === undefined || count === null ? null : short((close * count) / CRORE),
      sure ? book(y.equity, count) : null,
    ];
  });
  // A company that moved its year end has two reports in one financial year: the later one counts.
  return found.filter((y, i) => found[i + 1]?.[0] !== y[0]);
}

/** The same year read twice may differ this much without a split in between. */
const SAME = 1.08;
/** What was read now, after the older years read before, which Yahoo no longer sends. Their book value is put in today's shares by a year both have. */
export function keepYears(saved: YearFigures[] | null | undefined, fresh: YearFigures[]): YearFigures[] {
  if (!saved?.length || !fresh.length) return fresh.length ? fresh : (saved ?? []);
  const both = fresh.flatMap((f) => { const s = saved.find((y) => y[0] === f[0]); return s?.[6] && f[6] && f[6] / s[6] > 0 ? [f[6] / s[6]] : []; })[0];
  const times = both === undefined ? null : Math.abs(Math.log(both)) > Math.log(SAME) ? both : 1;
  const older = saved.filter((y) => y[0] < fresh[0][0]).map((y): YearFigures => [y[0], y[1], y[2], y[3], y[4], y[5], times === null || typeof y[6] !== "number" ? null : short(y[6] * times)]);
  return [...older, ...fresh].slice(-MOST_KEPT);
}

/** Ten times over in a year: next to nothing before, not growth. */
const MOST_GROWTH = 10;
/** A company that stopped reporting has no growth to speak of. */
const OLDEST = 2;
export interface BookGrowth { bookValueGrowth1y: number | null; bookValueGrowth3y: number | null; risingBookYears: number | null }
/** How book value per share grew up to the last year end. Null where a year is missing or was not above zero. */
export function bookGrowth(history: YearFigures[] | null | undefined, now = Date.now()): BookGrowth {
  const last = history?.at(-1)?.[0];
  if (last === undefined || last < financialYear(new Date(now)) - OLDEST) return { bookValueGrowth1y: null, bookValueGrowth3y: null, risingBookYears: null };
  const books = [0, 1, 2, 3].map((n) => history!.find((y) => y[0] === last - n)?.[6] ?? null);
  const grown = (n: number) => {
    const [a, b] = [books[0], books[n]];
    const rate = a === null || b === null || a <= 0 || b <= 0 ? null : (a / b) ** (1 / n) - 1;
    return rate !== null && rate > MOST_GROWTH ? null : rate;
  };
  const stopped = [0, 1, 2].findIndex((n) => (books[n] ?? 0) <= (books[n + 1] ?? 0));
  return { bookValueGrowth1y: grown(1), bookValueGrowth3y: grown(3), risingBookYears: books.some((b) => b === null) ? null : stopped < 0 ? 3 : stopped };
}
