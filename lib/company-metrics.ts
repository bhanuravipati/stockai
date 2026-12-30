/**
 * Metrics we work out ourselves, because Yahoo gives none or gives them wrong. Pure and client-safe.
 * `yearlyMetrics` reads the yearly statements; `workedOut` needs today's price, so it runs when the figures are read, not when saved.
 */
import { worthItsBook } from "./picks/fair-price";
import type { PeerFetchResult, PeerMetrics } from "./yfinance";

/** One year of Yahoo's statements, by its own names. Money is in the currency the company reports in. */
export interface YearRow {
  date: string | Date;
  totalRevenue?: number; operatingRevenue?: number; costOfRevenue?: number; grossProfit?: number;
  EBIT?: number; operatingIncome?: number; pretaxIncome?: number; interestExpense?: number; netIncome?: number; taxRateForCalcs?: number;
  totalAssets?: number; currentAssets?: number; currentLiabilities?: number; workingCapital?: number;
  stockholdersEquity?: number; investedCapital?: number; retainedEarnings?: number; totalLiabilitiesNetMinorityInterest?: number;
  totalDebt?: number; longTermDebt?: number; inventory?: number; accountsReceivable?: number; accountsPayable?: number; ordinarySharesNumber?: number;
  operatingCashFlow?: number; capitalExpenditure?: number; freeCashFlow?: number;
}
/** One month's closing price. */
export interface MonthBar { date: string; close: number }

/** Saved beside the metrics for `workedOut`, and never sent to a page. */
interface Parts {
  /** Altman's score before the part that needs the market value. */
  altmanBase?: number;
  /** The price three and five years ago, and what the Nifty grew a year over the same three. */
  price3y?: number;
  price5y?: number;
  nifty3y?: number;
  /** The middle P/E of its last year ends. */
  pastPe?: number;
  /** Free cash flow in rupees, the average of three years. */
  fcf3y?: number;
  /** When the statements and past prices were read, and the price then. */
  readAt?: number;
  readPrice?: number;
}
const PARTS: ReadonlySet<string> = new Set<keyof Parts>(["altmanBase", "price3y", "price5y", "nifty3y", "pastPe", "fcf3y", "readAt", "readPrice"]);
export type YearlyMetrics = Partial<PeerMetrics> & Parts;

type Num = number | null;
const num = (v: number | null | undefined): Num => (typeof v === "number" && Number.isFinite(v) ? v : null);
const over = (a: number | null | undefined, b: number | null | undefined): Num => (num(a) === null || !num(b) ? null : a! / b!);
/** Divided by something that only makes sense above zero, such as equity or sales. */
const share = (a: number | null | undefined, b: number | null | undefined): Num => ((num(b) ?? 0) > 0 ? over(a, b) : null);
const sum = (...parts: Num[]): Num => (parts.some((p) => p === null) ? null : parts.reduce<number>((t, p) => t + p!, 0));
const times = (a: Num, b: number): Num => (a === null ? null : a * b);

const DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;
const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000;
/** Statements come months after the year ends; anything older is a company that stopped reporting. */
const OLDEST_YEARS = 2;
/** Yahoo's share counts move a little without any new shares. */
const SAME_SHARES = 1.001;

/** Below this part of its yearly high, a price has almost always been split and Yahoo's older prices have not. */
const FORGOTTEN_SPLIT = 0.15;

/** No real month does this: Yahoo missed a split or a merger of shares, and its older prices mean nothing. */
const IMPOSSIBLE_FALL = 0.3;
const IMPOSSIBLE_RISE = 5;
/** Statements change four times a year, so they and the past prices are read once a week. */
const READ_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;
/** Such a move since then may be a split, after which the old prices are wrong. */
const READ_AGAIN_MOVE = 0.2;
/** Ten times over: a company with next to no capital, not a very good one. */
const MOST_ROCE = 10;
const MOST_OTHER_INCOME = 1 / 3;
/** Less new capital than this share of the old, and its return is only noise. */
const LEAST_NEW_CAPITAL = 0.1;

/** Banks, other lenders and insurers: cash flow, working capital and return on capital say nothing about them. */
export const isLender = (sector?: string | null, industry?: string | null) => sector === "Financial Services" && worthItsBook(industry ?? null);

/** A year's growth from a year that was above zero. */
const growth = (now: Num, before: Num): Num => (now === null || before === null || before <= 0 ? null : now / before - 1);
const growthAYear = (now: Num, before: Num, years: number): Num =>
  now === null || before === null || now <= 0 || before <= 0 ? null : (now / before) ** (1 / years) - 1;

const sales = (y?: YearRow) => num(y?.totalRevenue ?? y?.operatingRevenue);
const eps = (y?: YearRow) => share(y?.netIncome, y?.ordinarySharesNumber);
const roe = (y?: YearRow) => share(y?.netIncome, y?.stockholdersEquity);
const freeCash = (y?: YearRow) => num(y?.freeCashFlow) ?? sum(num(y?.operatingCashFlow), num(y?.capitalExpenditure));
const capital = (y?: YearRow) => (num(y?.totalAssets) === null || num(y?.currentLiabilities) === null ? null : y!.totalAssets! - y!.currentLiabilities!);
const roce = (y?: YearRow) => { const r = share(y?.EBIT, capital(y)); return r !== null && Math.abs(r) > MOST_ROCE ? null : r; };
const minus = (a: Num, b: Num): Num => (a === null || b === null ? null : a - b);
const average = (values: Num[]): Num => (values.length < 3 || values.some((v) => v === null) ? null : times(sum(...values), 1 / values.length));

/** Piotroski's nine yes-or-no questions. Null unless all nine can be answered. */
function piotroski(now: YearRow, before?: YearRow): Num {
  const debt = (y?: YearRow) => (num(y?.totalLiabilitiesNetMinorityInterest) === null ? null : share(y!.longTermDebt ?? 0, y!.totalAssets));
  const pairs = (read: (y?: YearRow) => Num) => [read(now), read(before)] as const;
  const better = ([a, b]: readonly [Num, Num]) => (a === null || b === null ? null : a > b);
  const [debtNow, debtBefore] = pairs(debt);
  const [sharesNow, sharesBefore] = pairs((y) => num(y?.ordinarySharesNumber));
  const profit = num(now.netIncome);
  const cash = num(now.operatingCashFlow);
  const answers = [
    profit === null ? null : profit > 0,
    cash === null ? null : cash > 0,
    cash === null || profit === null ? null : cash > profit,
    better(pairs((y) => share(y?.netIncome, y?.totalAssets))),
    debtNow === null || debtBefore === null ? null : debtNow < debtBefore || debtNow === 0,
    better(pairs((y) => share(y?.currentAssets, y?.currentLiabilities))),
    sharesNow === null || sharesBefore === null ? null : sharesNow <= sharesBefore * SAME_SHARES,
    better(pairs((y) => share(y?.grossProfit, sales(y)))),
    better(pairs((y) => share(sales(y), y?.totalAssets))),
  ];
  return answers.some((a) => a === null) ? null : answers.filter(Boolean).length;
}

/** `rate` turns the statements into rupees; null leaves money out and keeps the ratios. */
export function yearlyMetrics(rows: YearRow[], { lender, rate, now = Date.now() }: { lender: boolean; rate: number | null; now?: number }): YearlyMetrics {
  // Yahoo sends an empty row for the oldest year.
  const years = rows
    .filter((r) => num(r.netIncome) !== null || sales(r) !== null)
    .map((r) => ({ ...r, at: new Date(r.date) }))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const y = years.at(-1);
  if (!y || now - y.at.getTime() > OLDEST_YEARS * YEAR_MS) return {};
  const back = (n: number) => years.find((r) => r.at.getUTCFullYear() === y.at.getUTCFullYear() - n);
  const before = back(1);
  const three = back(3);
  const money = (v: Num) => (rate === null ? null : times(v, rate));
  const margin = (r?: YearRow) => share(r?.EBIT, sales(r));

  const debtorDays = times(share(y.accountsReceivable, sales(y)), DAYS);
  const inventoryDays = times(share(y.inventory, y.costOfRevenue), DAYS);
  const payableDays = times(share(y.accountsPayable, y.costOfRevenue), DAYS);
  const working = num(y.workingCapital);
  const assets = num(y.totalAssets);
  const lastThree = [y, before, back(2)];
  const newCapital = minus(capital(y), capital(three));
  const debtToEquity = (r?: YearRow) => share(r?.totalDebt, r?.stockholdersEquity);
  // Counted back from the newest year, and stops at the first that did not rise.
  const rises = [0, 1, 2].map((n) => minus(sales(back(n)), sales(back(n + 1))));
  const firstNoRise = rises.findIndex((r) => (r ?? 0) <= 0);

  const everyone: Record<string, Num> = {
    operatingCashFlow: money(num(y.operatingCashFlow)),
    freeCashFlow: money(freeCash(y)),
    roe3y: average([0, 1, 2].map((n) => roe(back(n)))),
    salesGrowth1y: growth(sales(y), sales(before)),
    salesGrowth3y: growthAYear(sales(y), sales(three), 3),
    profitGrowth1y: growth(num(y.netIncome), num(before?.netIncome)),
    profitGrowth3y: growthAYear(num(y.netIncome), num(three?.netIncome), 3),
    epsGrowth1y: growth(eps(y), eps(before)),
    epsGrowth3y: growthAYear(eps(y), eps(three), 3),
    netWorthGrowth3y: growthAYear(num(y.stockholdersEquity), num(three?.stockholdersEquity), 3),
    shareGrowth3y: growthAYear(num(y.ordinarySharesNumber), num(three?.ordinarySharesNumber), 3),
    risingSalesYears: rises.some((r) => r === null) ? null : firstNoRise < 0 ? rises.length : firstNoRise,
    debtToEquityChange3y: minus(debtToEquity(y), debtToEquity(three)),
    profitableYears: three ? years.slice(-4).filter((r) => (r.netIncome ?? 0) > 0).length : null,
    totalAssets: money(assets),
    netWorth: money(num(y.stockholdersEquity)),
    totalLiabilities: money(num(y.totalLiabilitiesNetMinorityInterest)),
  };
  const notLenders: Record<string, Num> = lender ? {} : {
    roce: roce(y),
    roce3y: average([0, 1, 2].map((n) => roce(back(n)))),
    roic: num(y.EBIT) === null || num(y.taxRateForCalcs) === null ? null : share(y.EBIT! * (1 - y.taxRateForCalcs!), y.investedCapital),
    assetTurnover: share(sales(y), assets),
    marginChange1y: margin(y) === null || margin(before) === null ? null : margin(y)! - margin(before)!,
    interestCover: share(y.EBIT, y.interestExpense),
    ebit: money(num(y.EBIT)),
    interestExpense: money(num(y.interestExpense)),
    workingCapital: money(working),
    debtorDays, inventoryDays, payableDays,
    cashCycle: debtorDays === null || payableDays === null ? null : debtorDays + (inventoryDays ?? 0) - payableDays,
    inventoryTurnover: share(y.costOfRevenue, y.inventory),
    cashToProfit: share(y.operatingCashFlow, y.netIncome),
    capex: money(num(y.capitalExpenditure) === null ? null : Math.abs(y.capitalExpenditure!)),
    capexToSales: num(y.capitalExpenditure) === null ? null : share(Math.abs(y.capitalExpenditure!), sales(y)),
    fcfMargin: share(freeCash(y), sales(y)),
    piotroski: piotroski(y, before),
    ebitGrowth3y: growthAYear(num(y.EBIT), num(three?.EBIT), 3),
    roceChange3y: minus(roce(y), roce(three)),
    returnOnNewCapital: newCapital === null || newCapital < LEAST_NEW_CAPITAL * Math.abs(capital(three)!) ? null : share(minus(num(y.EBIT), num(three?.EBIT)), newCapital),
    cashToProfit3y: share(sum(...lastThree.map((r) => num(r?.operatingCashFlow))), sum(...lastThree.map((r) => num(r?.netIncome)))),
    fcf3y: money(average(lastThree.map(freeCash))),
    accruals: share(minus(num(y.netIncome), num(y.operatingCashFlow)), assets),
    otherIncomeShare: share(minus(num(y.EBIT), num(y.operatingIncome)), y.pretaxIncome),
    altmanBase: sum(times(share(working, assets), 1.2), times(share(y.retainedEarnings, assets), 1.4), times(share(y.EBIT, assets), 3.3), share(sales(y), assets)),
  };
  return Object.fromEntries(Object.entries({ ...everyone, ...notLenders }).filter(([, v]) => v !== null && Number.isFinite(v)));
}

/**
 * What the monthly closes of the last years say. Yahoo dates a month by its first day in India, which can be the last day of the month before in UTC.
 * `rate` turns profit into rupees, as for `yearlyMetrics`.
 */
export function priceMetrics(bars: MonthBar[], years: YearRow[], { rate, now = Date.now() }: { rate: number | null; now?: number }): YearlyMetrics {
  if (bars.some((b, i) => i > 0 && (b.close < IMPOSSIBLE_FALL * bars[i - 1].close || b.close > IMPOSSIBLE_RISE * bars[i - 1].close))) return {};
  const month = (at: number) => new Date(at).toISOString().slice(0, 7);
  const closes = new Map(bars.map((b) => [month(Date.parse(b.date) + DAY_MS), b.close]));
  // The month end nearest to today, that many years ago.
  const near = month(now - 15 * DAY_MS);
  const ago = (n: number) => closes.get(`${Number(near.slice(0, 4)) - n}${near.slice(4)}`);
  const price5y = ago(5);

  let peak = 0;
  let fall = 0;
  const since = `${Number(near.slice(0, 4)) - 5}${near.slice(4)}`;
  for (const [at, close] of closes) {
    if (at < since) continue;
    peak = Math.max(peak, close);
    fall = Math.min(fall, close / peak - 1);
  }

  const pastPes = years
    .flatMap((y) => { const pe = share(closes.get(month(new Date(y.date).getTime())), times(eps(y), rate ?? NaN)); return pe === null ? [] : [pe]; })
    .sort((a, b) => a - b);
  const middle = pastPes.length >> 1;
  const found: YearlyMetrics = {
    price3y: ago(3),
    price5y,
    biggestFall5y: price5y === undefined ? undefined : fall,
    pastPe: pastPes.length < 3 ? undefined : pastPes.length % 2 ? pastPes[middle] : (pastPes[middle - 1] + pastPes[middle]) / 2,
  };
  return Object.fromEntries(Object.entries(found).filter(([, v]) => num(v) !== null));
}

/** Growth a year up to the last close, for an index. */
export function indexGrowth(bars: MonthBar[], years: number, now = Date.now()): Num {
  const { price3y, price5y } = priceMetrics(bars, [], { rate: null, now });
  return growthAYear(num(bars.at(-1)?.close), num(years === 3 ? price3y : price5y), years);
}

/** Whether the statements and past prices of a company should be read again. */
export function readAgain(saved: YearlyMetrics | null | undefined, price: number | null, now = Date.now()): boolean {
  if (!saved?.readAt || now - saved.readAt > READ_AGAIN_MS) return true;
  return !!saved.readPrice && !!price && Math.abs(price / saved.readPrice - 1) > READ_AGAIN_MOVE;
}

/**
 * Greenblatt's magic formula: a place for return on capital plus a place for EBIT over enterprise value, 1 the best.
 * He leaves out finance and utilities. We also leave out those living on one-off gains, which would otherwise fill the first places.
 */
export function magicRanks(rows: Pick<PeerFetchResult, "symbol" | "sector" | "roce" | "ebit" | "enterpriseValue" | "otherIncomeShare">[]): Map<string, number> {
  const ranked = rows.flatMap((r) => {
    const cheap = share(r.ebit, r.enterpriseValue);
    const outside = r.sector === "Financial Services" || r.sector === "Utilities" || (r.otherIncomeShare ?? 0) > MOST_OTHER_INCOME;
    return outside || num(r.roce) === null || cheap === null || cheap <= 0 ? [] : [{ symbol: r.symbol, good: r.roce!, cheap, places: 0 }];
  });
  for (const by of ["good", "cheap"] as const) [...ranked].sort((a, b) => b[by] - a[by]).forEach((r, i) => { r.places += i; });
  return new Map(ranked.sort((a, b) => a.places - b.places || b.good - a.good).map((r, i) => [r.symbol, i + 1]));
}

/** Adds what follows from the saved figures and today's price. */
export function workedOut(saved: PeerFetchResult & YearlyMetrics): PeerFetchResult {
  const { altmanBase, nifty3y, pastPe, fcf3y } = saved;
  let { price3y, price5y } = saved;
  let m = Object.fromEntries(Object.entries(saved).filter(([key]) => !PARTS.has(key))) as unknown as PeerFetchResult;
  const lender = isLender(m.sector, m.industry);
  const gap = (a?: number, b?: number): Num => { const r = share(a, b); return r === null ? null : r - 1; };
  const netDebt = lender || num(m.totalDebt) === null || num(m.totalCash) === null ? null : m.totalDebt! - m.totalCash!;
  const altman = share(m.marketCap, m.totalLiabilities);
  if (num(m.price) !== null && num(m.fiftyTwoWeekHigh) !== null && m.price! < FORGOTTEN_SPLIT * m.fiftyTwoWeekHigh!) {
    m = { ...m, return1y: undefined, avg50: undefined, avg200: undefined, fiftyTwoWeekHigh: undefined, fiftyTwoWeekLow: undefined };
    price3y = price5y = undefined;
  }
  const priceGrowth3y = growthAYear(num(m.price), num(price3y), 3);
  const kept = num(m.payoutRatio) !== null && m.payoutRatio! >= 0 && m.payoutRatio! <= 1 ? 1 - m.payoutRatio! : null;
  const found: Record<string, Num> = {
    priceGrowth3y,
    priceGrowth5y: growthAYear(num(m.price), num(price5y), 5),
    marketCapGrowth3y: priceGrowth3y === null || num(m.shareGrowth3y) === null ? null : (1 + priceGrowth3y) * (1 + m.shareGrowth3y!) - 1,
    beatNifty3y: minus(priceGrowth3y, num(nifty3y)),
    peVsPast: (m.peRatio ?? 0) > 0 ? gap(m.peRatio, pastPe) : null,
    priceAheadOfEps3y: minus(priceGrowth3y, num(m.epsGrowth3y)),
    salesSpeedUp: minus(num(m.salesGrowth1y), num(m.salesGrowth3y)),
    pegReal: (m.peRatio ?? 0) > 0 ? share(m.peRatio, times(num(m.epsGrowth3y), 100)) : null,
    sustainableGrowth: (m.roe ?? 0) > 0 && kept !== null ? m.roe! * kept : null,
    fcfYield3y: lender ? null : share(fcf3y, m.marketCap),
    earningsYield: share(1, m.peRatio),
    fcfYield: lender ? null : share(m.freeCashFlow, m.marketCap),
    priceToCashFlow: lender ? null : share(m.marketCap, m.operatingCashFlow),
    priceToFcf: lender ? null : share(m.marketCap, m.freeCashFlow),
    grahamNumber: (m.trailingEps ?? 0) > 0 && (m.bookValue ?? 0) > 0 ? Math.sqrt(22.5 * m.trailingEps! * m.bookValue!) : null,
    netDebt,
    netDebtToEbitda: share(netDebt, m.ebitda),
    debtToEbitda: lender ? null : share(m.totalDebt, m.ebitda),
    aboveAvg50: gap(m.price, m.avg50),
    aboveAvg200: gap(m.price, m.avg200),
    avg50Over200: gap(m.avg50, m.avg200),
    fromHigh: gap(m.price, m.fiftyTwoWeekHigh),
    fromLow: gap(m.price, m.fiftyTwoWeekLow),
    tradedValue: num(m.avgVolume) === null || num(m.price) === null ? null : m.avgVolume! * m.price!,
    targetUpside: gap(m.targetPrice, m.price),
    altmanZ: lender || num(altmanBase) === null || altman === null ? null : altmanBase! + 0.6 * altman,
  };
  for (const [key, value] of Object.entries(found)) if (value !== null && Number.isFinite(value)) (m as unknown as Record<string, number>)[key] = value;
  return m;
}
