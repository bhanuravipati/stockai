/** The two halves of the record, worked out from Yahoo figures. No fetching here. */
import type { CalendarYear, Figures, FiscalYear, Item, PeerRow, Points } from "./types";

export interface PriceBar { date: string; close: number; volume?: number }
export interface IncomeRow { date: string; revenue?: number; operatingRevenue?: number; netIncome?: number; ebit?: number }
export interface BalanceRow { date: string; totalAssets?: number; currentLiabilities?: number; stockholdersEquity?: number }

const YEARS_SHOWN = 5;
const DAY = 86_400_000;
/** How far from the wanted day a price may be: long holidays, not a missing year. */
const MAX_GAP_DAYS = 14;

export const isFinancial = (sector?: string | null) => sector === "Financial Services";
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const finite = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);

/** First of the +2, +1, 0, -1 limits the value reaches; otherwise -2. */
const atLeast = (v: number, limits: [number, number, number, number]): Points => {
  const i = limits.findIndex((limit) => v >= limit);
  return ([2, 1, 0, -1] as const)[i] ?? -2;
};

/** The close on `date`, or the last one shortly before it. */
export function closeOn(bars: PriceBar[], date: string): number | null {
  let found: PriceBar | null = null;
  for (const bar of bars) {
    if (bar.date > date) break;
    found = bar;
  }
  return found && Date.parse(date) - Date.parse(found.date) <= MAX_GAP_DAYS * DAY ? found.close : null;
}

const yearsBefore = (date: string, years: number) => `${Number(date.slice(0, 4)) - years}${date.slice(4)}`.replace("-02-29", "-02-28");

export function returnOver(bars: PriceBar[], years: number): number | null {
  const last = bars.at(-1);
  if (!last) return null;
  const start = closeOn(bars, yearsBefore(last.date, years));
  return start ? last.close / start - 1 : null;
}

/** Growth a year from the first to the last value. Null unless both ends are positive. */
export function yearlyGrowth(values: (number | null)[]): number | null {
  const known = values.flatMap((v, i) => (finite(v) ? [{ v, i }] : []));
  const first = known[0];
  const last = known.at(-1);
  if (!first || !last || first.i === last.i || first.v <= 0 || last.v <= 0) return null;
  return (last.v / first.v) ** (1 / (last.i - first.i)) - 1;
}

/** Money is turned into rupees; ratios need no conversion. With no exchange rate, money is left out. */
export function fiscalYears(
  income: IncomeRow[],
  balance: BalanceRow[],
  { shares, rate, financial }: { shares: number | null; rate: number | null; financial: boolean }
): FiscalYear[] {
  const money = (v: number | undefined) => (finite(v) && rate !== null ? v * rate : null);
  const byDate = new Map(balance.map((b) => [b.date, b]));
  return income
    // Yahoo sends an empty row for the oldest year.
    .filter((r) => finite(r.revenue ?? r.operatingRevenue) || finite(r.netIncome))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-YEARS_SHOWN)
    .map((row) => {
      const b = byDate.get(row.date);
      const capital = finite(b?.totalAssets) && finite(b?.currentLiabilities) ? b.totalAssets - b.currentLiabilities : null;
      const profit = money(row.netIncome);
      return {
        year: `FY${row.date.slice(2, 4)}`,
        sales: money(row.revenue ?? row.operatingRevenue),
        profit,
        // On today's share count, so a split or bonus issue cannot look like a fall in earnings.
        eps: profit !== null && shares ? profit / shares : null,
        roe: finite(row.netIncome) && finite(b?.stockholdersEquity) && b.stockholdersEquity > 0 ? row.netIncome / b.stockholdersEquity : null,
        roce: !financial && finite(row.ebit) && capital !== null && capital > 0 ? row.ebit / capital : null,
      };
    });
}

export function calendarYears(stock: PriceBar[], nifty: PriceBar[], shares: number | null): CalendarYear[] {
  const last = stock.at(-1);
  if (!last) return [];
  const byYear = new Map<string, PriceBar[]>();
  for (const bar of stock) byYear.set(bar.date.slice(0, 4), [...(byYear.get(bar.date.slice(0, 4)) ?? []), bar]);
  const change = (bars: PriceBar[], from: string, to: string) => {
    const a = closeOn(bars, from);
    const b = closeOn(bars, to);
    return a && b ? b / a - 1 : null;
  };
  return [...byYear.keys()].sort().slice(-YEARS_SHOWN).map((year) => {
    const bars = byYear.get(year)!;
    const partial = year === last.date.slice(0, 4);
    const end = partial ? last.date : `${year}-12-31`;
    const before = `${Number(year) - 1}-12-31`;
    const volumes = bars.flatMap((b) => (finite(b.volume) ? [b.volume] : []));
    return {
      year,
      partial,
      marketCap: shares ? bars.at(-1)!.close * shares : null,
      volume: volumes.length ? volumes.reduce((s, v) => s + v, 0) / volumes.length : null,
      stock: change(stock, before, end),
      nifty: change(nifty, before, end),
    };
  });
}

export function againstNifty(stock: PriceBar[], nifty: PriceBar[]): Figures["againstNifty"] {
  const last = stock.at(-1);
  if (!last) return [];
  // Both measured to the same day, even when one series is a day ahead.
  const index = nifty.filter((b) => b.date <= last.date);
  return [1, 3, 5].flatMap((years) => {
    const s = returnOver(stock, years);
    const n = returnOver(index, years);
    return s === null || n === null ? [] : [{ years, stock: s, nifty: n }];
  });
}

type Draft = { id: string; label: string; score: Points | null; text: string; notApplicable?: boolean };
const missing = (id: string, label: string, what: string): Draft => ({ id, label, score: null, text: `Yahoo Finance has no ${what}.` });
const skip = (id: string, label: string, why: string): Draft => ({ id, label, score: null, text: why, notApplicable: true });
const finish = (segment: Item["segment"], drafts: Draft[]): Item[] => drafts.map((d) => ({ ...d, segment, sourceIds: ["yahoo"] }));

function growthSignal(id: string, label: string, what: string, values: (number | null)[]): Draft {
  const known = values.filter(finite);
  if (known.length < 2) return missing(id, label, `${what} for two or more years`);
  const first = known[0];
  const last = known.at(-1)!;
  if (last <= 0) return { id, label, score: -2, text: `The company made a loss in its latest year.` };
  if (first <= 0) return { id, label, score: 1, text: `The company went from a loss to a profit.` };
  const g = yearlyGrowth(values)!;
  const years = values.findLastIndex(finite) - values.findIndex(finite);
  return {
    id, label, score: atLeast(g, [0.2, 0.1, 0.05, 0]),
    text: `${what[0].toUpperCase()}${what.slice(1)} ${g >= 0 ? "grew" : "fell"} ${pct(Math.abs(g))} a year over ${years} year${years === 1 ? "" : "s"}.`,
  };
}

export interface RecordInput {
  sector?: string | null;
  roe?: number;
  debtToEquity?: number; // Yahoo percent: 45 = 0.45 times
  /** Of the profit itself. Yahoo's `earningsGrowth` is per share, so it differs once a company issues shares. */
  quarterProfitGrowth?: number;
}

export function fundamentalItems({ sector, roe, debtToEquity, quarterProfitGrowth }: RecordInput, figures: Figures): Item[] {
  const financial = isFinancial(sector);
  const latest = figures.fiscal.at(-1);
  const returnOnEquity = roe ?? latest?.roe ?? null;
  const roce = latest?.roce ?? null;
  const nifty = [1, 3].map((years): Draft => {
    const id = `nifty_${years}y`;
    const label = `Against Nifty, ${years} year${years === 1 ? "" : "s"}`;
    const row = figures.againstNifty.find((r) => r.years === years);
    if (!row) return skip(id, label, "The share has not traded that long, or there is no price history.");
    const yearly = (r: number) => (1 + r) ** (1 / years) - 1;
    const gap = yearly(row.stock) - yearly(row.nifty);
    return {
      id, label, score: atLeast(gap, [0.1, 0.02, -0.02, -0.1]),
      text: `The share returned ${pct(row.stock)} over ${years} year${years === 1 ? "" : "s"}; the Nifty 50 returned ${pct(row.nifty)}. Dividends are left out of both.`,
    };
  });
  return finish("fundamentals", [
    returnOnEquity === null
      ? missing("roe", "Return on equity", "return on equity")
      : { id: "roe", label: "Return on equity", score: atLeast(returnOnEquity, [0.2, 0.15, 0.1, 0.05]), text: `It earns ${pct(returnOnEquity)} a year on shareholders' money. 15% or more is good.` },
    financial
      ? skip("roce", "Return on capital employed", "Not used for banks and other financial companies.")
      : roce === null
        ? missing("roce", "Return on capital employed", "figures for return on capital employed")
        : { id: "roce", label: "Return on capital employed", score: atLeast(roce, [0.25, 0.18, 0.12, 0.07]), text: `It earns ${pct(roce)} a year on all the capital it uses. 18% or more is good.` },
    growthSignal("sales_growth", "Sales growth", financial ? "revenue after interest paid" : "sales", figures.fiscal.map((y) => y.sales)),
    growthSignal("eps_growth", "EPS growth", "earnings per share", figures.fiscal.map((y) => y.eps)),
    quarterProfitGrowth === undefined
      ? missing("quarter_profit", "Latest quarter", "profit growth for the latest quarter")
      : { id: "quarter_profit", label: "Latest quarter", score: atLeast(quarterProfitGrowth, [0.2, 0.1, 0.03, -0.05]), text: `Profit in the latest quarter ${quarterProfitGrowth >= 0 ? "rose" : "fell"} ${pct(Math.abs(quarterProfitGrowth))} from a year earlier.` },
    financial
      ? skip("debt", "Debt", "Borrowing is a financial company's business, so debt is not scored.")
      : debtToEquity === undefined
        ? missing("debt", "Debt", "debt figure")
        : { id: "debt", label: "Debt", score: atLeast(-debtToEquity, [-20, -60, -120, -200]), text: `Debt is ${(debtToEquity / 100).toFixed(2)} times shareholders' money.` },
    ...nifty,
  ]);
}

const PEER_MEASURES = [
  { key: "roe", label: "Return on equity" },
  { key: "roce", label: "Return on capital employed" },
  { key: "salesGrowth", label: "Sales growth" },
  { key: "epsGrowth", label: "EPS growth" },
  { key: "expectedEps", label: "Expected EPS growth" },
  { key: "shareReturn", label: "Share return, 3 years" },
] as const;

/** Each measure by how many competitors the company beats. */
export function peerItems(rows: PeerRow[], sector?: string | null): Item[] {
  const own = rows.find((r) => r.isCurrent);
  const others = rows.filter((r) => !r.isCurrent);
  return finish(
    "peers",
    PEER_MEASURES.map(({ key, label }): Draft => {
      const id = `peer_${key}`;
      if (key === "roce" && isFinancial(sector)) return skip(id, label, "Not used for banks and other financial companies.");
      const mine = own?.[key] ?? null;
      const theirs = others.flatMap((r) => (r[key] === null ? [] : [r[key] as number]));
      if (mine === null || theirs.length < 2) return { id, label, score: null, text: "Not enough competitors have this figure to compare." };
      const beaten = theirs.filter((v) => mine > v).length;
      return {
        id, label, score: atLeast(beaten / theirs.length, [0.8, 0.6, 0.4, 0.2]),
        text: `${pct(mine)}, better than ${beaten} of ${theirs.length} competitors.`,
      };
    })
  );
}
