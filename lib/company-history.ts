/** What a company was, year by year, for the 3D market's time machine. Pure and client-safe. */
import type { MonthBar, YearRow } from "./company-metrics";

/** One reported year, in ₹ Cr: the financial year (26 is April 2025 to March 2026), sales, profit, debt, owners' money and market value at its end. */
export type YearFigures = [year: number, sales: number | null, profit: number | null, debt: number | null, equity: number | null, value: number | null];

const CRORE = 1e7;
const DAY_MS = 24 * 60 * 60 * 1000;
const MOST_YEARS = 5;
/** So many more shares, without the owners' money growing nearly as much, is a bonus or a split. */
const SPLIT = 1.45;
const NEARLY = 1.3;

const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const short = (v: number | null) => (v === null ? null : Number(v.toPrecision(5)));
const month = (at: number) => new Date(at).toISOString().slice(0, 7);

/** The Indian financial year most of these twelve months lie in. */
export function financialYear(end: Date): number {
  return new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 3, 1)).getUTCFullYear() % 100;
}

/**
 * Yahoo's old prices are as after every split, but its old share counts often are not. A year's count is raised to match
 * when the next one is far higher and no money came in for it.
 */
function evenShares(years: { shares: number | null; equity: number | null }[], today: number | null): (number | null)[] {
  let times = 1;
  let [later, laterEquity]: [number | null, number | null] = [today, null];
  return years.map((y) => y).reverse().map(({ shares, equity }) => {
    if (shares === null || shares <= 0) return null;
    const more = later === null ? 1 : later / shares;
    const money = laterEquity !== null && equity !== null && equity > 0 ? laterEquity / equity : 1;
    if (more > SPLIT && more > money * NEARLY) times *= more / Math.max(1, money);
    [later, laterEquity] = [shares, equity];
    return shares * times;
  }).reverse();
}

/** `rate` turns the statements into rupees; without it the money is not known. `shares` is how many there are today. */
export function yearlyHistory(rows: YearRow[], bars: MonthBar[], { rate, shares }: { rate: number | null; shares: number | null }): YearFigures[] {
  if (rate === null) return [];
  const years = rows
    .map((r) => ({ at: new Date(r.date), sales: num(r.totalRevenue ?? r.operatingRevenue), profit: num(r.netIncome), debt: num(r.totalDebt), equity: num(r.stockholdersEquity), shares: num(r.ordinarySharesNumber) }))
    .filter((y) => y.sales !== null || y.profit !== null)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(-MOST_YEARS);
  const closes = new Map(bars.map((b) => [month(Date.parse(b.date) + DAY_MS), b.close]));
  const counts = evenShares(years, shares);
  const money = (v: number | null) => short(v === null ? null : (v * rate) / CRORE);
  const found = years.map((y, i): YearFigures => {
    const close = closes.get(month(y.at.getTime()));
    return [financialYear(y.at), money(y.sales), money(y.profit), money(y.debt), money(y.equity), close === undefined || counts[i] === null ? null : short((close * counts[i]!) / CRORE)];
  });
  // A company that moved its year end has two reports in one financial year: the later one counts.
  return found.filter((y, i) => found[i + 1]?.[0] !== y[0]);
}
