/** The three simple 3D worlds: stairs of checks, stacks of coins and a race. Each has one rule to read it by. Pure and client-safe. */
import type { YearFigures } from "../company-history";
import { formatPeerValue, getPeerColumn, toChartValue } from "../peer-columns";
import { familyOf } from "./families";
import { figuresAt, measured, type Measure, type Stop } from "./city";
import type { Explored } from "./explore";

const value = (c: Explored, key: string) => toChartValue(getPeerColumn(key)!, c[key as keyof Explored] as number | undefined);
const bySize = (a: Explored, b: Explored) => (b.marketCap ?? 0) - (a.marketCap ?? 0);
export const isLender = (c: Explored) => c.sector === "Financial Services";

/* ---- Stairs: one step up for every check passed ---- */

interface Rule { key: string; over?: number; under?: number; says: string }
export interface Check extends Rule {
  id: string;
  /** As a person would ask it. */
  label: string;
  /** Debt is a lender's trade, so it is asked something else. */
  lender?: Rule;
}
export const CHECKS: Check[] = [
  { id: "profit", label: "Does it make a profit?", key: "netMargin", over: 0, says: "Something is left of its sales after every cost" },
  { id: "growing", label: "Is it growing?", key: "salesGrowth3y", over: 10, says: "Sales grew more than 10% a year over three years" },
  { id: "debt", label: "Is its debt low?", key: "debtToEquity", under: 0.5, says: "Owes less than half of the owners' money. Banks and other finance companies must earn over 1% on all they own instead", lender: { key: "roa", over: 1, says: "Earns over 1% on all it owns" } },
  { id: "returns", label: "Does it earn well?", key: "roe", over: 15, says: "Earns more than ₹15 a year on every ₹100 of the owners' money" },
  { id: "price", label: "Is it priced below its peers?", key: "peVsIndustry", under: 0, says: "Its P/E is lower than the usual one in its industry" },
];
const BOOK_PRICE: Check = { id: "price", label: "Is it priced below its peers?", key: "pbVsIndustry", under: 0, says: "Its price over book value is lower than the usual one in its industry" };
const LEAST_FOR_USUAL = 5;
const LEAST_CHECKS = 3;
/**
 * What to ask these companies. When all are of one family, the questions are that trade's own: is each of its telling figures better than
 * the usual one here? So no cut-off has to be made up for a trade. Otherwise the same five for everybody.
 */
export function checksFor(companies: Explored[]): Check[] {
  const family = companies.length ? familyOf(companies[0].industry ?? "") : undefined;
  if (!family || companies.some((c) => familyOf(c.industry ?? "") !== family)) return CHECKS;
  const own = family.watch.flatMap((key): Check[] => {
    const column = getPeerColumn(key)!;
    const known = companies.map((c) => c[column.key] as number | undefined).filter((v): v is number => typeof v === "number" && Number.isFinite(v) && (!column.invert || v > 0)).sort((a, b) => a - b);
    if (column.neutral || known.length < LEAST_FOR_USUAL) return [];
    const usual = known[known.length >> 1];
    const limit = toChartValue(column, usual)!;
    const shown = formatPeerValue(column, usual).replace(/^\+/, "");
    return [{ id: key, key, label: `${column.label} ${column.invert ? "below" : "above"} ${shown}?`, says: `${column.about}. ${shown} is the middle one here`, ...(column.invert ? { under: limit } : { over: limit }) }];
  });
  if (own.length < LEAST_CHECKS) return CHECKS;
  const priced = own.some((c) => getPeerColumn(c.key)!.group === "Valuation");
  return priced ? own : [...own, family.money ? BOOK_PRICE : CHECKS.find((c) => c.id === "price")!];
}
export interface Result { pass: boolean | null; text: string }
/** Null when the figure is missing: that is no step up, and it is said. */
export function result(c: Explored, check: Check): Result {
  const rule = (isLender(c) && check.lender) || check;
  const v = value(c, rule.key);
  const column = getPeerColumn(rule.key)!;
  return { pass: v === null ? null : rule.over !== undefined ? v > rule.over : v < rule.under!, text: `${column.label} ${v === null ? "not known" : formatPeerValue(column, c[column.key] as number | undefined)}` };
}

export const MOST_CLIMBERS = 300;
export interface Climber { company: Explored; /** The step it stands on after no check, after the first, and so on. */ steps: number[] }
export function climb(companies: Explored[], checks: Check[]): Climber[] {
  return [...companies].sort(bySize).slice(0, MOST_CLIMBERS).map((company) => {
    const steps = [0];
    for (const check of checks) steps.push(steps[steps.length - 1] + (result(company, check).pass ? 1 : 0));
    return { company, steps };
  });
}

/* ---- Coins: each is ₹1 ---- */

export const COINS = {
  price: { label: "What you pay", title: "How much do you pay for ₹1 of its yearly profit?", rule: "Each coin is ₹1. A taller stack is a dearer company." },
  kept: { label: "What it keeps", title: "Out of ₹100 of sales, how much does it keep?", rule: "Each stack is ₹100 of sales. The gold coins are what is left as profit." },
} as const;
export type CoinKind = keyof typeof COINS;
export const TALLEST_STACK = 100;
export interface Stack {
  company: Explored;
  /** Null: no such figure, and `note` says why. */
  amount: number | null;
  /** The coins drawn, and the gold ones among them. */
  coins: number; gold: number;
  /** What is usual in its industry, for the price only. */
  usual: number | null;
  note: string;
}
const rupees = (v: number) => `₹${v >= 100 ? Math.round(v).toLocaleString("en-IN") : v.toFixed(v < 10 ? 1 : 0)}`;

/** Cheapest first for the price, most kept first for the profit. Those with no figure come last. */
export function stacks(companies: Explored[], kind: CoinKind): Stack[] {
  const all = companies.map((company): Stack => {
    if (kind === "price") {
      const pe = company.peRatio ?? null;
      const amount = pe !== null && pe > 0 ? pe : null;
      const coins = Math.min(TALLEST_STACK, Math.max(amount ? 1 : 0, Math.round(amount ?? 0)));
      return { company, amount, coins, gold: coins, usual: company.industryPe && company.industryPe > 0 ? company.industryPe : null, note: amount ? rupees(amount) : (company.netIncome ?? 0) < 0 || (pe !== null && pe <= 0) ? "Loss" : "No figure" };
    }
    const amount = value(company, "netMargin");
    return { company, amount, coins: amount === null ? 0 : 100, gold: Math.min(100, Math.max(0, Math.round(amount ?? 0))), usual: null, note: amount === null ? "No figure" : amount < 0 ? `Loses ${rupees(-amount)}` : rupees(amount) };
  });
  return all.sort((a, b) => (a.amount === null ? 1 : 0) - (b.amount === null ? 1 : 0) || (kind === "price" ? a.amount! - b.amount! : b.amount! - a.amount!) || 0);
}
/** Margins on sales say nothing about a lender. */
export const canStack = (c: Explored, kind: CoinKind) => kind === "price" || !isLender(c);

/** The largest first, a page at a time; whoever is open joins the first page. */
export function pageOf(companies: Explored[], page: number, size: number, open: string | null): Explored[] {
  const all = [...companies].sort(bySize);
  const shown = all.slice(page * size, (page + 1) * size);
  const wanted = page === 0 && open && !shown.some((c) => c.symbol === open) ? all.find((c) => c.symbol === open) : undefined;
  return wanted ? [...shown.slice(0, size - 1), wanted] : shown;
}

/* ---- The race: further is grown more since the start ---- */

export interface Runner { company: Explored; /** Its size at each stop, with 1 at the start. */ at: number[]; /** ₹ Cr at each stop. */ amounts: number[] }
/** Only those above zero at the start and known at the end can be measured. A missing year between keeps the one before. */
export function runnersOf(companies: Explored[], history: Record<string, YearFigures[]>, stops: Stop[], measure: Measure): Runner[] {
  return companies.flatMap((company) => {
    const known = stops.map((s) => measured(figuresAt(company, history, s), measure));
    const first = known[0];
    if (!first || first <= 0 || known[known.length - 1] === null || known[known.length - 1] === undefined) return [];
    const amounts: number[] = [];
    for (const v of known) amounts.push(v ?? amounts[amounts.length - 1]);
    return [{ company, amounts, at: amounts.map((v) => v / first) }];
  });
}
/** The end of the track: one far winner must not leave everybody else at the start. */
export function trackEnd(runners: Runner[]): number {
  const best = runners.map((r) => Math.max(...r.at)).sort((a, b) => b - a);
  return Math.max(1.5, Math.min(best[0] ?? 0, (best[2] ?? best[0] ?? 0) * 1.6));
}
/** Even marks along the track, in growth since the start. */
export function marksOf(end: number): number[] {
  const step = [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100].find((s) => (end - 1) / s <= 5) ?? 500;
  return Array.from({ length: Math.floor((end - 1) / step + 1e-9) + 1 }, (_, i) => 1 + i * step);
}
export const grownText = (x: number) => (x >= 3 ? `${x.toFixed(1)} times` : `${x >= 1 ? "+" : "−"}${Math.abs(Math.round((x - 1) * 100))}%`);
export const ranked = (runners: Runner[], stop: number) => [...runners].sort((a, b) => b.at[stop] - a.at[stop]);

/** Every figure the three worlds read. */
export const WORLD_KEYS = [...new Set(["marketCap", BOOK_PRICE.key, "peRatio", "industryPe", "netMargin", "revenue", "netIncome", ...CHECKS.flatMap((c) => [c.key, ...(c.lender ? [c.lender.key] : [])])])];
