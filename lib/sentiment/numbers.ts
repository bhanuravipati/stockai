import { MULTIPLES, type SplitEvent } from "@/lib/price-splits";
import { formatINR } from "@/lib/format";
import type { Answer, AnswerScore, Source } from "./types";

const rupees = (n: number) => formatINR(n, { decimals: 0 });

export interface ProfitGrowth {
  rate: number;
  years: number;
  /** A year in between made a loss, so the rate says little. */
  uneven?: boolean;
}

export interface NumbersInput {
  sector?: string;
  industry?: string;
  marketCap?: number; // rupees
  price?: number;
  twoHundredDayAverage?: number;
  peRatio?: number;
  peerPeRatios: number[];
  revenueGrowth?: number; // fraction: 0.15 = 15%
  earningsGrowth?: number;
  operatingCashflow?: number;
  freeCashflow?: number;
  debtToEquity?: number; // Yahoo percent: 45 = 0.45x
  recommendationMean?: number; // 1 = strong buy, 5 = sell
  analystCount?: number;
  priceToBook?: number;
  roe?: number; // fraction
  dividendYield?: number; // fraction
  targetMeanPrice?: number;
  /** Year-end P/Es over up to the last five years, oldest first. */
  pastPERatios?: number[];
  /** Yearly growth in annual profit across the statements on file. */
  profitGrowthYears?: ProfitGrowth;
}

// Rules of thumb behind the valuation lenses.
const BOND_YIELD = 0.07; // India 10-year government bond
const COST_OF_EQUITY = 0.13;
const LYNCH_GROWTH_CAP = 50; // percent
const PAST_YEARS = 5;

/** Score and reason; a third value `true` marks a question that cannot apply to this company. */
type Result = [AnswerScore | null, string] | [null, string, true];

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

/** First of the +2, +1, 0, -1 limits the value passes; otherwise -2. */
function band(passes: [boolean, boolean, boolean, boolean]): AnswerScore {
  const i = passes.indexOf(true);
  return ([2, 1, 0, -1] as const)[i] ?? -2;
}

const atLeast = (v: number, a: number, b: number, c: number, d: number) => band([v >= a, v >= b, v >= c, v >= d]);
const atMost = (v: number, a: number, b: number, c: number, d: number) => band([v <= a, v <= b, v <= c, v <= d]);

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function valuation({ peRatio, peerPeRatios }: NumbersInput): Result {
  const peers = peerPeRatios.filter((p) => p > 0);
  if (!peRatio || peRatio <= 0 || peers.length < 2) return [null, "Not enough P/E data to compare with peers."];
  const mid = median(peers);
  return [
    atMost(peRatio / mid, 0.7, 0.9, 1.1, 1.4),
    `The P/E is ${peRatio.toFixed(1)} against a typical ${mid.toFixed(1)} for similar companies.`,
  ];
}

const doesNotApply = (why: string): Result => [null, `Does not apply: ${why}`, true];
const missing = (what: string): Result => [null, `Not answered: there is no ${what}.`];
const losing = "the company has no positive earnings, so its P/E means nothing.";

/** Graham: price against sqrt(22.5 x EPS x book value per share); the ratio depends only on P/E x P/B. */
function grahamValue({ price, peRatio, priceToBook }: NumbersInput): Result {
  if (!price || !peRatio || peRatio <= 0) return doesNotApply(losing);
  if (!priceToBook || priceToBook <= 0) return doesNotApply("there is no positive book value per share.");
  const grahamNumber = Math.sqrt(22.5 * (price / peRatio) * (price / priceToBook));
  const ratio = Math.sqrt((peRatio * priceToBook) / 22.5);
  return [
    atMost(ratio, 0.7, 1.0, 1.5, 2.5),
    `The Graham number is ${rupees(grahamNumber)} against a price of ${rupees(price)}; Graham wanted P/E times P/B under 22.5, and it is ${(peRatio * priceToBook).toFixed(1)}.`,
  ];
}

/** Lynch: (earnings growth % + dividend yield %) / P/E; 2 or more is excellent, under 1 poor. */
function lynchValue({ peRatio, earningsGrowth, dividendYield, profitGrowthYears: years }: NumbersInput): Result {
  if (!peRatio || peRatio <= 0) return doesNotApply(losing);
  // Lynch meant long-run growth; one quarter's change is a noisy stand-in, used only when there is nothing better.
  const growth = years?.rate ?? earningsGrowth;
  if (growth == null) return missing("earnings growth figure");
  if (years?.uneven) return doesNotApply("it made a loss on the way, so its yearly profit growth means little.");
  const growthPct = Math.min(growth * 100, LYNCH_GROWTH_CAP);
  const capped = growth * 100 > LYNCH_GROWTH_CAP ? `, counted as ${LYNCH_GROWTH_CAP}%,` : "";
  const yieldPct = (dividendYield ?? 0) * 100;
  const ratio = (growthPct + yieldPct) / peRatio;
  const which = years ? `Profit growth of ${pct(growth)} a year over ${years.years} years${capped}` : `The latest quarter's earnings growth of ${pct(growth)}${capped}`;
  return [
    atLeast(ratio, 2, 1.5, 1, 0.5),
    `${which} plus a ${yieldPct.toFixed(1)}% dividend yield, over a P/E of ${peRatio.toFixed(1)}, gives ${ratio.toFixed(2)}; Lynch called 2 or more excellent and under 1 poor.`,
  ];
}

/** Buffett: a high return on equity without leaning on debt. */
function buffettQuality({ sector, roe, debtToEquity }: NumbersInput): Result {
  if (roe == null) return missing("return-on-equity figure");
  const base = atLeast(roe, 0.2, 0.15, 0.1, 0.05);
  // Borrowing is a lender's business, so debt only counts against other companies.
  const heavyDebt = sector !== "Financial Services" && debtToEquity != null && debtToEquity > 100;
  const score = (heavyDebt ? Math.max(-2, base - 1) : base) as AnswerScore;
  return [
    score,
    `Return on equity is ${pct(roe)}${heavyDebt ? `, with debt at ${(debtToEquity! / 100).toFixed(2)} times equity` : ""}; Buffett looks for 15% or more without heavy debt.`,
  ];
}

/** The cash the business throws off for each rupee of share price, against government bonds. */
function ownerYield({ sector, freeCashflow, marketCap }: NumbersInput): Result {
  if (sector === "Financial Services") return doesNotApply("free cash flow means little for a financial company.");
  if (freeCashflow == null || !marketCap) return missing("free cash flow or market value figure");
  const y = freeCashflow / marketCap;
  return [
    atLeast(y, BOND_YIELD, 0.05, 0.03, 0.01),
    `Free cash flow is ${pct(y)} of the market value, against about ${pct(BOND_YIELD)} from a 10-year government bond.`,
  ];
}

function growthUpside({ price, targetMeanPrice, analystCount }: NumbersInput): Result {
  if (!analystCount || analystCount < 3) return doesNotApply("fewer than three analysts set a price target.");
  if (!price || !targetMeanPrice) return missing("analyst price target");
  const gap = targetMeanPrice / price - 1;
  return [
    atLeast(gap, 0.25, 0.1, -0.05, -0.15),
    `Analysts' average target is ${rupees(targetMeanPrice)}, ${pct(Math.abs(gap))} ${gap >= 0 ? "above" : "below"} the price.`,
  ];
}

function ownHistory({ peRatio, pastPERatios = [] }: NumbersInput): Result {
  if (!peRatio || peRatio <= 0) return doesNotApply(losing);
  if (pastPERatios.length < 3) return doesNotApply("fewer than three past years with profits to compare.");
  const usual = median(pastPERatios);
  return [
    atMost(peRatio / usual, 0.8, 0.95, 1.1, 1.3),
    `The P/E is ${peRatio.toFixed(1)} against its usual ${usual.toFixed(1)} over the last ${pastPERatios.length} years.`,
  ];
}

/** For lenders: price-to-book against the P/B its return on equity justifies (ROE / cost of equity). */
function pbValue({ priceToBook, roe }: NumbersInput): Result {
  if (priceToBook == null) return missing("price-to-book figure");
  if (priceToBook <= 0) return doesNotApply("the company has no positive book value.");
  if (roe == null) return missing("return-on-equity figure");
  if (roe <= 0) return doesNotApply("return on equity is not positive.");
  const fair = roe / COST_OF_EQUITY;
  return [
    atMost(priceToBook / fair, 0.7, 1.0, 1.3, 1.8),
    `Price-to-book is ${priceToBook.toFixed(2)}; a ${pct(roe)} return on equity justifies about ${fair.toFixed(2)}.`,
  ];
}

/**
 * Yearly earnings per share in rupees. Yahoo often has none for Indian annual results, so the year's profit is divided by
 * its own share count: today's count understates the earnings of a company that has issued shares since.
 */
export function yearlyEps(
  years: { date: string; netIncome?: number | null; dilutedEps?: number | null; basicEps?: number | null }[],
  balance: { date: string; sharesOutstanding?: number }[],
  { sharesNow, rate }: { sharesNow: number | undefined; rate: number }
): { date: string; eps?: number }[] {
  const counts = new Map(balance.map((b) => [b.date, b.sharesOutstanding]));
  return years.map(({ date, netIncome, dilutedEps, basicEps }) => {
    const shares = counts.get(date) || sharesNow;
    const eps = dilutedEps ?? basicEps ?? (netIncome != null && shares ? netIncome / shares : undefined);
    return { date, eps: eps === undefined ? undefined : eps * rate };
  });
}

/** Share counts closer than this need no split to explain them. */
export const SAME_SHARES = 1.15;

/**
 * What the share counts of past results must be multiplied by, because the prices already stand on the shares after a split.
 * 1 when Yahoo has restated them, or nothing was split since; null when it cannot be told.
 */
export function splitSince(last: { date: string; shares: number | undefined }, sharesNow: number | undefined, splits: SplitEvent[]): number | null {
  const size = splits.filter((s) => new Date(s.date).toISOString().slice(0, 10) > last.date).reduce((all, s) => (all * s.numerator) / s.denominator, 1);
  if (size === 1) return 1;
  if (!last.shares || !sharesNow || !Number.isFinite(size) || size <= 0) return null;
  const ratio = sharesNow / last.shares;
  if (ratio < SAME_SHARES && ratio > 1 / SAME_SHARES) return 1;
  // Yahoo may record the split and leave out a bonus given with it.
  return MULTIPLES.map((m) => (size > 1 ? size * m : size / m)).find((f) => Math.abs(ratio / f - 1) <= 0.06) ?? null;
}

/** Year-end P/E for each of the last five annual results: the close on or before that date / its EPS. */
export function pastPERatios(
  eps: { date: string; eps?: number }[],
  prices: { date: string; close: number }[]
): number[] {
  const sorted = [...prices].sort((a, b) => a.date.localeCompare(b.date));
  return [...eps]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-PAST_YEARS)
    .flatMap(({ date, eps: e }) => {
      if (!e || e <= 0) return [];
      const close = sorted.filter((p) => p.date <= date).at(-1)?.close;
      return close ? [close / e] : [];
    });
}

function growth(value: number | undefined, what: string): Result {
  if (value == null) return [null, `No ${what} growth figure available.`];
  const direction = value >= 0 ? "grew" : "fell";
  return [atLeast(value, 0.2, 0.1, 0.03, -0.05), `${what[0].toUpperCase()}${what.slice(1)} ${direction} ${pct(Math.abs(value))} year on year.`];
}

function cashConversion({ sector, operatingCashflow: ocf, freeCashflow: fcf }: NumbersInput): Result {
  if (sector === "Financial Services") return [null, "Cash-flow measures do not apply to financial companies."];
  if (ocf == null) return [null, "No cash-flow figures available."];
  if (ocf <= 0) return [-2, "The day-to-day business is losing cash."];
  if (fcf == null) return [null, "No free cash-flow figure available."];
  if (fcf < 0) return [-1, "After investment spending, the company is using more cash than it makes."];
  const ratio = fcf / ocf;
  const score: AnswerScore = ratio >= 0.6 ? 2 : ratio >= 0.3 ? 1 : 0;
  return [score, `${pct(ratio)} of operating cash is left over after investment spending.`];
}

function debtLevel({ sector, debtToEquity }: NumbersInput): Result {
  if (sector === "Financial Services") return [null, "Debt-to-equity does not apply to financial companies."];
  if (debtToEquity == null) return [null, "No debt figure available."];
  return [atMost(debtToEquity, 20, 60, 120, 200), `Debt is ${(debtToEquity / 100).toFixed(2)} times shareholders' equity.`];
}

function priceTrend({ price, twoHundredDayAverage: avg }: NumbersInput): Result {
  if (!price || !avg) return [null, "No price trend data available."];
  const gap = price / avg - 1;
  const side = gap >= 0 ? "above" : "below";
  return [atLeast(gap, 0.15, 0.03, -0.03, -0.15), `The share price is ${pct(Math.abs(gap))} ${side} its 200-day average.`];
}

function analystView({ recommendationMean: mean, analystCount: count }: NumbersInput): Result {
  if (mean == null || !count || count < 3) return [null, "Fewer than three analysts cover this company."];
  return [
    atMost(mean, 1.8, 2.4, 3.2, 3.8),
    `${count} analysts average ${mean.toFixed(1)} on a scale from 1 (strong buy) to 5 (sell).`,
  ];
}

export function scoreNumbers(input: NumbersInput, ticker: string): { answers: Answer[]; source: Source } {
  const results: Record<string, Result> = {
    valuation: valuation(input),
    revenue_growth: growth(input.revenueGrowth, "revenue"),
    profit_growth: growth(input.earningsGrowth, "profit"),
    cash_conversion: cashConversion(input),
    debt_level: debtLevel(input),
    price_trend: priceTrend(input),
    analyst_view: analystView(input),
    graham_value: grahamValue(input),
    lynch_value: lynchValue(input),
    buffett_quality: buffettQuality(input),
    owner_yield: ownerYield(input),
    growth_upside: growthUpside(input),
    own_history: ownHistory(input),
    pb_value: pbValue(input),
  };
  return {
    answers: Object.entries(results).map(([questionId, [score, reason, notApplicable]]) => ({
      questionId,
      score,
      reason,
      sourceIds: ["yahoo"],
      ...(notApplicable ? { notApplicable } : {}),
    })),
    source: { id: "yahoo", url: `https://finance.yahoo.com/quote/${encodeURIComponent(ticker)}`, title: "Yahoo Finance" },
  };
}

/**
 * Some Indian companies (Infosys, Wipro) report to Yahoo in US dollars while the price is in rupees.
 * Cash figures are turned into rupees; with no exchange rate they are dropped rather than misread.
 */
export function inRupees(input: NumbersInput, rate: number | null): NumbersInput {
  if (rate === 1) return input;
  if (rate === null) return { ...input, freeCashflow: undefined, operatingCashflow: undefined, pastPERatios: [] };
  const times = (v?: number) => (v == null ? undefined : v * rate);
  return { ...input, freeCashflow: times(input.freeCashflow), operatingCashflow: times(input.operatingCashflow) };
}

/** Yearly profit growth from the oldest to the newest annual result; none unless both ends are profits. */
export function profitGrowthYears(statements: { date: string; netIncome?: number }[]): ProfitGrowth | undefined {
  const known = statements.filter((s) => s.netIncome != null).sort((a, b) => a.date.localeCompare(b.date));
  if (known.length < 2) return undefined;
  const first = known[0].netIncome!;
  const last = known.at(-1)!.netIncome!;
  if (first <= 0 || last <= 0) return undefined;
  const years = known.length - 1;
  return { rate: Math.round(((last / first) ** (1 / years) - 1) * 1000) / 1000, years, ...(known.some((s) => s.netIncome! <= 0) && { uneven: true }) };
}

