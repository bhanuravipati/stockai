/**
 * Metrics we work out ourselves, because Yahoo gives none or gives them wrong. Pure and client-safe.
 * `yearlyMetrics` reads the yearly statements; `workedOut` needs today's price, so it runs when the figures are read, not when saved.
 */
import { bookGrowth, type YearFigures } from "./company-history";
import { isBankLayout, provisions, type BankRow, type Flow } from "./money-flow";
import { bookValue, cashValue, LONG_TERM_GROWTH, worthItsBook } from "./picks/fair-price";
import type { PeerFetchResult, PeerMetrics } from "./yfinance";

/** One year of Yahoo's statements, by its own names. Money is in the currency the company reports in. */
export interface YearRow extends BankRow {
  date: string | Date;
  totalRevenue?: number; operatingRevenue?: number; costOfRevenue?: number; grossProfit?: number;
  EBIT?: number; operatingIncome?: number; pretaxIncome?: number; interestExpense?: number; netIncome?: number; taxRateForCalcs?: number;
  totalAssets?: number; currentAssets?: number; currentLiabilities?: number; workingCapital?: number;
  stockholdersEquity?: number; investedCapital?: number; retainedEarnings?: number; totalLiabilitiesNetMinorityInterest?: number;
  totalDebt?: number; longTermDebt?: number; inventory?: number; accountsReceivable?: number; accountsPayable?: number; ordinarySharesNumber?: number;
  operatingCashFlow?: number; capitalExpenditure?: number; freeCashFlow?: number; reconciledDepreciation?: number; cashDividendsPaid?: number;
  netPPE?: number; constructionInProgress?: number; goodwillAndOtherIntangibleAssets?: number; tangibleBookValue?: number;
  cashCashEquivalentsAndShortTermInvestments?: number; investmentinFinancialAssets?: number; taxProvision?: number; sellingGeneralAndAdministration?: number;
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
  /** What turned the statements into rupees, for the quarters read on other days. */
  rate?: number;
  /** Which set of metrics was worked out: see `MADE`. */
  made?: number;
  /** Earnings per share in rupees, the average of three years, and assets one could sell, in rupees. */
  eps3y?: number;
  tangibleBook?: number;
  /** What relative strength is ranked by (lib/recent-metrics.ts). */
  strength?: number;
  /** Its last years, for the 3D market's time machine and book value. Empty when Yahoo has none. */
  history?: YearFigures[];
  /** Where every ₹100 it earned went, year by year (lib/money-flow.ts). */
  flows?: Flow[];
}
/** Raise it when `yearlyMetrics` or the history gains a figure, so that every company is read again at the next refresh and not a week later. */
export const MADE = 4;
const PARTS: ReadonlySet<string> = new Set<keyof Parts>(["altmanBase", "price3y", "price5y", "nifty3y", "pastPe", "fcf3y", "readAt", "readPrice", "rate", "made", "eps3y", "tangibleBook", "strength", "history", "flows"]);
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

/** Loans costing more than this a year mean the debt was mostly repaid before the year ended. */
const MOST_COST_OF_DEBT = 0.5;
/** An industry's middle P/E or P/B means little with fewer companies. */
const LEAST_IN_INDUSTRY = 5;

/** Below this part of its yearly high, a price has almost always been split and Yahoo's older prices have not. */
const FORGOTTEN_SPLIT = 0.15;

/** No real month does this: Yahoo missed a split or a merger of shares, and its older prices mean nothing. */
const IMPOSSIBLE_FALL = 0.3;
const IMPOSSIBLE_RISE = 5;
/** Statements change four times a year, so they and the past prices are read once a week. */
const READ_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;
/** Such a move since then may be a split, after which the old prices are wrong. */
const READ_AGAIN_MOVE = 0.2;
/** Ten times over, up or down: a company with next to no capital or sales, not a very good or bad one. */
const MOST_TIMES = 10;
const sane = (r: Num): Num => (r !== null && Math.abs(r) > MOST_TIMES ? null : r);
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
const roe = (y?: YearRow) => sane(share(y?.netIncome, y?.stockholdersEquity));
const freeCash = (y?: YearRow) => num(y?.freeCashFlow) ?? sum(num(y?.operatingCashFlow), num(y?.capitalExpenditure));
const capital = (y?: YearRow) => (num(y?.totalAssets) === null || num(y?.currentLiabilities) === null ? null : y!.totalAssets! - y!.currentLiabilities!);
const roce = (y?: YearRow) => sane(share(y?.EBIT, capital(y)));
const minus = (a: Num, b: Num): Num => (a === null || b === null ? null : a - b);
const average = (values: Num[]): Num => (values.length < 3 || values.some((v) => v === null) ? null : times(sum(...values), 1 / values.length));

const lowest = (values: Num[]): Num => (values.some((v) => v === null) ? null : Math.min(...(values as number[])));
const middleOf = (values: number[]) => { const s = [...values].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const margin = (y?: YearRow) => sane(share(y?.EBIT, sales(y)));
const grossMargin = (y?: YearRow) => sane(share(y?.grossProfit, sales(y)));

/** Beneish's eight signs that profit was dressed up. Above about -1.78 he calls it likely. */
function beneish(now: YearRow, before?: YearRow): Num {
  if (!before) return null;
  const pair = (read: (y: YearRow) => Num) => share(read(now), read(before));
  const depreciation = (y: YearRow) => share(y.reconciledDepreciation, sum(num(y.reconciledDepreciation), num(y.netPPE)));
  const soft = (y: YearRow) => minus(1, share(sum(num(y.currentAssets), num(y.netPPE)), y.totalAssets));
  const softBefore = soft(before);
  return sum(
    -4.84,
    times(pair((y) => share(y.accountsReceivable, sales(y))), 0.92),
    times(share(grossMargin(before), grossMargin(now)), 0.528),
    // Nothing soft the year before: no change to speak of.
    softBefore !== null && softBefore <= 0 ? 0.404 : times(pair(soft), 0.404),
    times(pair(sales), 0.892),
    times(share(depreciation(before), depreciation(now)), 0.115),
    times(pair((y) => share(y.sellingGeneralAndAdministration, sales(y))) ?? 1, -0.172),
    times(share(minus(num(now.netIncome), num(now.operatingCashFlow)), now.totalAssets), 4.679),
    times(pair((y) => share(sum(y.longTermDebt ?? 0, num(y.currentLiabilities)), y.totalAssets)), -0.327),
  );
}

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

/** Below this share of what it owns, deposits are not what a lender lives on, and loans over deposits says nothing. */
const LEAST_DEPOSITS = 0.25;
/** A payments bank hardly lends: its few loans say nothing. */
const LEAST_LOANS = 0.05;
/** A bank's own figures. Its margin is on everything it owns; banks quote theirs on loans and bonds only, so theirs is a little higher. */
function bankMetrics(y: YearRow, before?: YearRow): Record<string, Num> {
  if (!isBankLayout(y)) return {};
  const middle = (read: (r: YearRow) => Num) => (before ? times(sum(read(y), read(before)), 1 / 2) : null);
  const owed = (r: YearRow) => minus(num(r.totalAssets), num(r.stockholdersEquity));
  const income = sum(num(y.netInterestIncome), num(y.nonInterestIncome));
  const aside = num(provisions(y));
  const costs = minus(income, sum(num(y.pretaxIncome), aside));
  const deposits = (share(y.totalDeposits, y.totalAssets) ?? 0) >= LEAST_DEPOSITS;
  const lends = (share(y.netLoan, y.totalAssets) ?? 0) >= LEAST_LOANS;
  return {
    interestMargin: share(y.netInterestIncome, middle((r) => num(r.totalAssets))),
    costOfFunds: share(y.interestExpense, middle(owed)),
    provisionsToLoans: !lends ? null : share(aside, middle((r) => num(r.netLoan))),
    loanGrowth1y: !lends ? null : growth(num(y.netLoan), num(before?.netLoan)),
    depositGrowth1y: deposits ? growth(num(y.totalDeposits), num(before?.totalDeposits)) : null,
    loansToDeposits: deposits && lends ? share(y.netLoan, y.totalDeposits) : null,
    // An insurer's claims would count as the bank's costs.
    costToIncome: y.totalPremiumsEarned ? null : share(costs, income),
  };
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

  const four = [y, before, back(2), three];
  const each = <T,>(read: (r?: YearRow) => T) => four.map(read);
  const dividends = (r?: YearRow) => (num(r?.cashDividendsPaid) === null ? null : Math.abs(r!.cashDividendsPaid!));
  const ebitda = (r?: YearRow) => sum(num(r?.EBIT), num(r?.reconciledDepreciation));
  const daysOf = (part: Num, whole: Num) => times(share(part, whole), DAYS);
  const debtors = (r?: YearRow) => daysOf(num(r?.accountsReceivable), sales(r));
  const stock = (r?: YearRow) => daysOf(num(r?.inventory), num(r?.costOfRevenue));
  const usualDebt = before && num(before.totalDebt) !== null && num(y.totalDebt) !== null ? (y.totalDebt! + before.totalDebt!) / 2 : null;
  const costOfDebt = share(y.interestExpense, usualDebt);

  const everyone: Record<string, Num> = {
    eps3y: money(average(lastThree.map(eps))),
    tangibleBook: money(num(y.tangibleBookValue)),
    retainedEarnings: money(num(y.retainedEarnings)),
    assetsToEquity: share(assets, y.stockholdersEquity),
    intangiblesToNetWorth: share(y.goodwillAndOtherIntangibleAssets, y.stockholdersEquity),
    roeChange3y: minus(roe(y), roe(three)),
    lowestRoe4y: lowest(each(roe)),
    lowestSalesGrowth3y: lowest([0, 1, 2].map((n) => growth(sales(back(n)), sales(back(n + 1))))),
    shareGrowth1y: sane(growth(num(y.ordinarySharesNumber), num(before?.ordinarySharesNumber))),
    dividendGrowth3y: growthAYear(share(dividends(y), y.ordinarySharesNumber), share(dividends(three), three?.ordinarySharesNumber), 3),
    taxRate: share(y.taxProvision, y.pretaxIncome),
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
  const notLenders: Record<string, Num> = lender ? bankMetrics(y, before) : {
    debtChange1y: money(minus(num(y.totalDebt), num(before?.totalDebt))),
    debtChange3y: money(minus(num(y.totalDebt), num(three?.totalDebt))),
    costOfDebt: costOfDebt !== null && costOfDebt > MOST_COST_OF_DEBT ? null : costOfDebt,
    netBlock: money(num(y.netPPE)),
    netBlockGrowth1y: growth(num(y.netPPE), num(before?.netPPE)),
    netBlockGrowth3y: growthAYear(num(y.netPPE), num(three?.netPPE), 3),
    capitalWork: money(num(y.constructionInProgress)),
    capitalWorkToNetBlock: share(y.constructionInProgress, y.netPPE),
    liquidAssets: num(y.cashCashEquivalentsAndShortTermInvestments) === null ? null : money(y.cashCashEquivalentsAndShortTermInvestments! + (num(y.investmentinFinancialAssets) ?? 0)),
    ncavPerShare: money(share(minus(num(y.currentAssets), num(y.totalLiabilitiesNetMinorityInterest)), y.ordinarySharesNumber)),
    grossProfitToAssets: share(y.grossProfit, assets),
    grossMarginChange1y: minus(grossMargin(y), grossMargin(before)),
    marginChange3y: minus(margin(y), margin(three)),
    lowestMargin4y: lowest(each(margin)),
    lowestRoce4y: lowest(each(roce)),
    cashFlowGrowth3y: growthAYear(num(y.operatingCashFlow), num(three?.operatingCashFlow), 3),
    fcfGrowth3y: growthAYear(freeCash(y), freeCash(three), 3),
    cashToEbitda3y: share(sum(...lastThree.map((r) => num(r?.operatingCashFlow))), sum(...lastThree.map(ebitda))),
    positiveFcfYears: each(freeCash).some((v) => v === null) ? null : each(freeCash).filter((v) => v! > 0).length,
    capexToDepreciation: num(y.capitalExpenditure) === null ? null : share(Math.abs(y.capitalExpenditure!), y.reconciledDepreciation),
    dividendToFcf: share(dividends(y), freeCash(y)),
    workingCapitalDays: debtorDays === null || payableDays === null ? null : daysOf(sum(num(y.accountsReceivable), num(y.inventory) ?? 0, times(num(y.accountsPayable), -1)), sales(y)),
    fixedAssetTurnover: share(sales(y), y.netPPE),
    debtorDaysChange3y: minus(debtors(y), debtors(three)),
    inventoryDaysChange3y: minus(stock(y), stock(three)),
    ruleOf40: sum(sane(growth(sales(y), sales(before))), sane(share(freeCash(y), sales(y)))),
    beneish: beneish(y, before),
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
  if (!saved?.readAt || saved.made !== MADE || !saved.history || now - saved.readAt > READ_AGAIN_MS) return true;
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

type Places = { magicRank?: number; industryPe?: number; industryPb?: number; industrySalesShare?: number; relativeStrength?: number };

/** What can only be said beside everyone else: the magic formula, relative strength from 1 to 99, and a company's industry. */
export function placesAmongAll(rows: (PeerFetchResult & YearlyMetrics)[]): Map<string, Places> {
  const places = new Map<string, Places>(rows.map((r) => [r.symbol, {}]));
  for (const [symbol, rank] of magicRanks(rows)) places.get(symbol)!.magicRank = rank;

  const strong = rows.filter((r) => num(r.strength) !== null).sort((a, b) => a.strength! - b.strength!);
  strong.forEach((r, i) => { places.get(r.symbol)!.relativeStrength = 1 + Math.floor((98 * i) / Math.max(1, strong.length - 1)); });

  const industries = new Map<string, typeof rows>();
  for (const r of rows) if (r.industry) industries.set(r.industry, [...(industries.get(r.industry) ?? []), r]);
  for (const members of industries.values()) {
    const usual = (key: "peRatio" | "priceToBook") => {
      const values = members.map((r) => r[key] ?? 0).filter((v) => v > 0);
      return values.length < LEAST_IN_INDUSTRY ? undefined : middleOf(values);
    };
    const [industryPe, industryPb] = [usual("peRatio"), usual("priceToBook")];
    const all = members.reduce((t, r) => t + Math.max(0, r.revenue ?? 0), 0);
    for (const r of members) {
      Object.assign(places.get(r.symbol)!, { industryPe, industryPb, ...((r.revenue ?? 0) > 0 && members.length >= LEAST_IN_INDUSTRY && { industrySalesShare: r.revenue! / all }) });
    }
  }
  return places;
}

/** Adds what follows from the saved figures and today's price. */
export function workedOut(saved: PeerFetchResult & YearlyMetrics): PeerFetchResult {
  const { altmanBase, nifty3y, pastPe, fcf3y, eps3y, tangibleBook } = saved;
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
    ...bookGrowth(saved.history),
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
    peAverage3y: share(m.price, eps3y),
    priceToTangibleBook: share(m.marketCap, tangibleBook),
    evToEbit: share(m.enterpriseValue, m.ebit),
    peVsIndustry: (m.peRatio ?? 0) > 0 ? gap(m.peRatio, m.industryPe) : null,
    pbVsIndustry: (m.priceToBook ?? 0) > 0 ? gap(m.priceToBook, m.industryPb) : null,
    liquidToMarketCap: share(m.liquidAssets, m.marketCap),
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
  found.growthForPrice = (m.peRatio ?? 0) > 0 && (m.epsGrowth3y ?? 0) > 0 ? (100 * (m.epsGrowth3y! + (num(m.dividendYield) ?? 0))) / m.peRatio! : null;
  // The lower of the two growths: profit that outruns sales does not do so for ten years.
  const cash = (m.positiveFcfYears ?? 0) >= 3 ? found.fcfYield3y : null;
  const worth = lender ? share(bookValue(num(m.bookValue), num(m.roe)), m.price) : cash === null ? null : cashValue({ yearly: [cash, cash, cash], growth: Math.min(num(m.salesGrowth3y) ?? LONG_TERM_GROWTH, num(m.epsGrowth3y) ?? LONG_TERM_GROWTH) });
  found.worthGap = worth === null ? null : worth - 1;
  found.grahamUpside = found.grahamNumber === null ? null : gap(found.grahamNumber, m.price);
  for (const [key, value] of Object.entries(found)) if (value !== null && Number.isFinite(value)) (m as unknown as Record<string, number>)[key] = value;
  return m;
}
