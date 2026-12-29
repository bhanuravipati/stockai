/** What a share is worth from the company's own figures. Pure, no AI. Every price is in rupees a share. */
import { median, scoreNumbers, type NumbersInput } from "@/lib/sentiment/numbers";
import type { InvestorCheck } from "./score-types";

/** The return an investor would want from an Indian share, as in the health check. */
export const REQUIRED_RETURN = 0.13;
export const LONG_TERM_GROWTH = 0.06;
const YEARS = 10;
const LEAST_GROWTH = 0.03;
const MOST_GROWTH = 0.2;
const CASH_YEARS = 3;
const MIN_PAST_YEARS = 3;

const positive = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

export function ownPast(eps: number | null, pastPe: number[]): number | null {
  const usual = pastPe.filter(positive);
  return positive(eps) && usual.length >= MIN_PAST_YEARS ? eps * median(usual) : null;
}

/** Ten years of cash, growing at `growth` and easing to the long-term rate, then for ever after; all in today's money. */
function discounted(cash: number, growth: number, required: number): number {
  let value = 0;
  let year = cash;
  for (let t = 1; t <= YEARS; t++) {
    year *= 1 + growth + ((LONG_TERM_GROWTH - growth) * (t - 1)) / (YEARS - 1);
    value += year / (1 + required) ** t;
  }
  return value + (year * (1 + LONG_TERM_GROWTH)) / (required - LONG_TERM_GROWTH) / (1 + required) ** YEARS;
}

/** The average of the last three years, or null unless every one of them was positive. */
function steadyCash(yearly: number[]): number | null {
  const last = yearly.slice(-CASH_YEARS);
  return last.length === CASH_YEARS && last.every(positive) ? last.reduce((sum, n) => sum + n, 0) / CASH_YEARS : null;
}

/** `yearly`: free cash flow a share, oldest first. */
export function cashValue({ yearly, growth, required = REQUIRED_RETURN }: { yearly: number[]; growth: number; required?: number }): number | null {
  const cash = steadyCash(yearly);
  return cash === null ? null : discounted(cash, Math.min(MOST_GROWTH, Math.max(LEAST_GROWTH, growth)), required);
}

const SEARCH: [number, number] = [-0.3, 1];

/** The yearly growth in free cash flow that would make today's price fair. Held to -30% and 100%. */
export function growthAssumed(price: number, yearly: number[]): number | null {
  const cash = steadyCash(yearly);
  if (cash === null || !positive(price)) return null;
  let [low, high] = SEARCH;
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2;
    if (discounted(cash, middle, REQUIRED_RETURN) < price) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** Yahoo calls these financial too, but they live on fees or on what they hold, not on lending from their book. */
const NOT_ON_BOOK = new Set(["Asset Management", "Capital Markets", "Financial Data & Stock Exchanges", "Insurance Brokers"]);
/** For a financial company: whether book value says what it is worth, as it does for lenders and insurers. */
export const worthItsBook = (industry: string | null) => !industry || !NOT_ON_BOOK.has(industry);

/** For lenders, whose cash flow means little: book value is worth more the more it earns above long-term growth. */
export function bookValue(bookPerShare: number | null, roe: number | null): number | null {
  if (!positive(bookPerShare) || roe === null || !(roe > LONG_TERM_GROWTH)) return null;
  return (bookPerShare * (roe - LONG_TERM_GROWTH)) / (REQUIRED_RETURN - LONG_TERM_GROWTH);
}

/** The health check's own rules, with the least score that counts as a pass. */
const CHECKS: { id: InvestorCheck["id"]; question: string; passAt: number }[] = [
  { id: "graham", question: "graham_value", passAt: 1 },
  { id: "lynch", question: "lynch_value", passAt: 0 },
  { id: "buffett", question: "buffett_quality", passAt: 1 },
];

export function investorChecks(input: NumbersInput): InvestorCheck[] {
  const answers = new Map(scoreNumbers(input, "").answers.map((a) => [a.questionId, a]));
  return CHECKS.map(({ id, question, passAt }) => {
    const { score, reason } = answers.get(question)!;
    return { id, pass: score === null ? null : score >= passAt, reason };
  });
}
