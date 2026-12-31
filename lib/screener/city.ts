/** What the 3D market's buildings mean, the questions it answers, and its years. Pure and client-safe. */
import type { YearFigures } from "../company-history";
import { formatPeerValue, getPeerColumn, toChartValue } from "../peer-columns";
import { compileScreen, evaluateRow } from "./index";
import type { Explored } from "./explore";
import { standing } from "./shapes";

const value = (c: Explored, key: string) => toChartValue(getPeerColumn(key)!, c[key as keyof Explored] as number | undefined);

/* ---- A building ---- */

export interface Look {
  /** The part of its windows with light, from the profit margin. Null: not known, so no windows are drawn. */
  lit: number | null;
  /** 0 for a sound base, 1 for one full of cracks, from the debt. */
  crack: number;
}
/** Every window is lit from this margin on. */
const BRIGHT = 25;
/** Debt over the owners' money: cracks begin at the first, and are at their worst from the second. */
const DEBT = [1, 3];
export const lookOf = (margin: number | null, debtToEquity: number | null, lender: boolean): Look => ({
  lit: margin === null ? null : margin <= 0 ? 0 : Math.min(1, 0.15 + (0.85 * margin) / BRIGHT),
  // Borrowing is a lender's trade, so it says nothing about one.
  crack: lender || debtToEquity === null ? 0 : Math.min(1, Math.max(0, (debtToEquity - DEBT[0]) / (DEBT[1] - DEBT[0]))),
});
const isLending = (c: Explored) => c.sector === "Financial Services";
export const lookNow = (c: Explored): Look => lookOf(value(c, "netMargin"), value(c, "debtToEquity"), isLending(c));

/** So much of its plants still being built earns a crane. */
const CRANE = 15;
export const hasCrane = (c: Explored) => (value(c, "capitalWorkToNetBlock") ?? 0) >= CRANE;
/** Sun this far above the 200-day average price, rain this far below. */
const WEATHER = 8;
export const weatherOf = (c: Explored): 1 | 0 | -1 => { const v = value(c, "aboveAvg200") ?? 0; return v >= WEATHER ? 1 : v <= -WEATHER ? -1 : 0; };

/** Twice the sales is about a quarter taller, so the largest does not flatten all others and growth still shows. */
const RISE = 0.35;
export const rise = (amount: number | null, most: number) => (amount === null || amount <= 0 || most <= 0 ? 0 : (amount / most) ** RISE);

/** How tall it would be at its industry's usual P/E, over how tall it is. */
const [LEAST_GLASS, MOST_GLASS] = [0.3, 2.2];
export function glassOf(c: Explored): number | null {
  const { peRatio: pe, industryPe: usual } = c;
  return !pe || pe <= 0 || !usual || usual <= 0 ? null : Math.min(MOST_GLASS, Math.max(LEAST_GLASS, usual / pe));
}

/* ---- Asking the city ---- */

export interface Question {
  id: string;
  label: string;
  /** In the screener's own language, so it can be added to a screen. */
  query: string;
  /** What puts one before another, and what is said of each. */
  by: { key: string; lower?: boolean }[];
}
export const QUESTIONS: Question[] = [
  { id: "growing", label: "Growing but still cheap", query: "Sales Growth (3Y) > 15 AND Profit Growth (3Y) > 15 AND P/E vs Industry < 0", by: [{ key: "profitGrowth3y" }, { key: "salesGrowth3y" }, { key: "peVsIndustry", lower: true }] },
  { id: "quality", label: "Low debt, high returns", query: "Debt / Equity < 0.3 AND Lowest ROCE (4Y) > 18 AND Cash Flow / Profit (3Y) > 80", by: [{ key: "roce" }, { key: "cashToProfit3y" }, { key: "debtToEquity", lower: true }] },
  { id: "building", label: "Building new capacity", query: "Work in Progress / Net Block > 25 AND Sales Growth (3Y) > 10 AND Debt / Equity < 1", by: [{ key: "capitalWorkToNetBlock" }, { key: "salesGrowth3y" }, { key: "debtToEquity", lower: true }] },
  { id: "book", label: "Book value rising every year", query: "Years of Rising Book Value > 2 AND Book Value Growth (3Y) > 12 AND ROE > 15", by: [{ key: "bookValueGrowth3y" }, { key: "roe" }, { key: "priceToBook", lower: true }] },
  { id: "recovering", label: "Margins turning up", query: "Operating Margin Change (1Y) > 2 AND Quarterly Margin Change (1Y) > 2 AND Above 200D Average > 0", by: [{ key: "marginChange1y" }, { key: "quarterlyMarginChange1y" }, { key: "aboveAvg200" }] },
  { id: "weakening", label: "Losing strength", query: "Relative Strength < 30 AND Above 200D Average < 0 AND Quarterly Margin Change (1Y) < 0", by: [{ key: "relativeStrength", lower: true }, { key: "aboveAvg200", lower: true }, { key: "quarterlyMarginChange1y", lower: true }] },
  { id: "strained", label: "Strained by debt", query: "Debt / Equity > 1.5 AND Interest Coverage < 2", by: [{ key: "interestCover", lower: true }, { key: "debtToEquity" }, { key: "netMargin", lower: true }] },
];

export const keysOf = (questions: Question[]) => questions.flatMap((q) => {
  const c = compileScreen(q.query);
  return [...(c.ok ? c.plan.metricKeys : []), ...q.by.map((b) => b.key)];
});
/** Everything a building or a usual question needs. */
export const CITY_KEYS = [...new Set(["marketCap", "peRatio", "industryPe", "netMargin", "debtToEquity", "capitalWorkToNetBlock", "aboveAvg200", "revenue", "netIncome", "totalDebt", "netWorth", ...keysOf(QUESTIONS)])];

export interface Answer { all: Set<string>; stops: { company: Explored; why: string }[] }
const STOPS = 5;

/** Who fits, and the best few by their place among the companies shown. */
export function ask(question: Question, companies: Explored[]): Answer {
  const compiled = compileScreen(question.query);
  const fits = compiled.ok ? companies.filter((c) => evaluateRow(compiled.plan.ast, c)) : [];
  const others = question.by.map((b) => companies.flatMap((c) => value(c, b.key) ?? []));
  const score = (c: Explored) => question.by.reduce((sum, b, i) => { const v = value(c, b.key); return sum + (v === null ? 0 : standing(v, others[i], b.lower)); }, 0);
  const stops = fits.map((company) => ({ company, score: score(company) })).sort((a, b) => b.score - a.score).slice(0, STOPS);
  return {
    all: new Set(fits.map((c) => c.symbol)),
    stops: stops.map(({ company }) => ({ company, why: question.by.map((b) => { const column = getPeerColumn(b.key)!; return `${column.label} ${formatPeerValue(column, company[column.key] as number | undefined)}`; }).join(" · ") })),
  };
}

/* ---- The years ---- */

export const MEASURES = { sales: "Sales", profit: "Profit", value: "Market value" } as const;
export type Measure = keyof typeof MEASURES;
const AT: Record<Measure, 1 | 2 | 5> = { sales: 1, profit: 2, value: 5 };

/** One stop of the slider; `year` is null for today. */
export interface Stop { year: number | null; label: string }
/** A year only some have reported would show a half-empty city. */
const MOST_REPORTED = 0.4;

export function stopsOf(companies: Explored[], history: Record<string, YearFigures[]>): Stop[] {
  const count = new Map<number, number>();
  for (const c of companies) for (const [year] of history[c.symbol] ?? []) count.set(year, (count.get(year) ?? 0) + 1);
  const years = [...count].filter(([, n]) => n >= companies.length * MOST_REPORTED).map(([y]) => y).sort((a, b) => a - b);
  return [...years.map((year) => ({ year, label: `FY${String(year).padStart(2, "0")}` })), { year: null, label: "Now" }];
}

const CRORE = 1e7;
export function figuresAt(c: Explored, history: Record<string, YearFigures[]>, { year }: Stop): YearFigures | null {
  if (year !== null) return history[c.symbol]?.find((y) => y[0] === year) ?? null;
  const crore = (v?: number) => (typeof v === "number" ? v / CRORE : null);
  return [0, crore(c.revenue), crore(c.netIncome), crore(c.totalDebt), crore(c.netWorth), crore(c.marketCap)];
}
export const measured = (y: YearFigures | null, measure: Measure) => y?.[AT[measure]] ?? null;
export const lookAt = (c: Explored, y: YearFigures | null): Look =>
  !y ? { lit: null, crack: 0 } : lookOf(y[1] && y[1] > 0 && y[2] !== null ? (y[2] / y[1]) * 100 : null, y[3] !== null && y[4] && y[4] > 0 ? y[3] / y[4] : null, isLending(c));
/** In percent. Null from a year at or below zero. */
export const change = (now: number | null, before: number | null) => (now === null || before === null || before <= 0 ? null : (now / before - 1) * 100);

export interface Move { company: Explored; from: number; to: number }
/** Who climbed and who fell most places, among those with a figure at both ends. */
export function moves(companies: Explored[], history: Record<string, YearFigures[]>, measure: Measure, first: Stop, last: Stop, most = 5): { up: Move[]; down: Move[]; among: number } {
  const both = companies.flatMap((company) => {
    const [a, b] = [measured(figuresAt(company, history, first), measure), measured(figuresAt(company, history, last), measure)];
    return a === null || b === null ? [] : [{ company, a, b, from: 0, to: 0 }];
  });
  [...both].sort((x, y) => y.a - x.a).forEach((r, i) => { r.from = i + 1; });
  [...both].sort((x, y) => y.b - x.b).forEach((r, i) => { r.to = i + 1; });
  const list = both.map(({ company, from, to }) => ({ company, from, to })).sort((x, y) => y.from - y.to - (x.from - x.to));
  return { up: list.filter((r) => r.to < r.from).slice(0, most), down: list.filter((r) => r.to > r.from).reverse().slice(0, most), among: both.length };
}
