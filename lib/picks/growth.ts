/** What growth investors look for, checked on the company's own figures. Pure, no AI, and never part of the score. */
import { yearlyGrowth } from "@/lib/portfolio/figures";
import type { FiscalYear } from "@/lib/portfolio/types";
import type { GrowthCheck } from "./score-types";

const SALES_BAR = 0.15;
/** William O'Neil's own figure for yearly profit growth. */
const PROFIT_BAR = 0.25;
const CAPITAL_BAR = 0.15;
/** A quarter that grew more than this had almost nothing to compare with. */
const MOST_QUARTER = 10;
/** Faster growth than this rarely lasts, so no price is excused by it. */
const MOST_COUNTED = 0.5;

export interface GrowthInput {
  /** Oldest first. */
  fiscal: Pick<FiscalYear, "year" | "sales" | "profit" | "roe" | "roce">[];
  financial: boolean;
  /** The latest quarter against the same quarter a year before; 0.15 means 15%. */
  quarterSales: number | null;
  quarterProfit: number | null;
  pe: number | null;
  /** On expected earnings; used before `pe` when known. */
  forwardPe: number | null;
}

const known = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);
/** One decimal, and the checks judge the same rounded figure, so a line can never say 15% and fail a bar of 15%. */
const shown = (n: number) => Math.round(n * 1000) / 1000;
const pct = (n: number) => `${(Math.abs(n) * 100).toFixed(1)}%`;
const bar = (n: number) => `${Math.round(n * 100)}%`;
const list = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]);

function span(fiscal: GrowthInput["fiscal"], of: "sales" | "profit") {
  const used = fiscal.filter((y) => known(y[of]));
  const rate = yearlyGrowth(fiscal.map((y) => y[of]));
  return rate === null ? null : { rate: shown(rate), over: `a year from ${used[0].year} to ${used.at(-1)!.year}` };
}

export function growthChecks({ fiscal, financial, quarterSales, quarterProfit, pe, forwardPe }: GrowthInput): GrowthCheck[] {
  const sales = span(fiscal, "sales");
  const profits = fiscal.filter((y) => known(y.profit));
  const losses = profits.filter((y) => y.profit! <= 0).map((y) => y.year);
  const latestLoss = losses.length > 0 && losses.at(-1) === profits.at(-1)!.year;
  const profit = losses.length ? null : span(fiscal, "profit");
  const uneven = `It made a loss in ${list(losses)}, so a yearly growth rate would mislead.`;
  const moved = (rate: number) => `${rate < 0 ? "fell" : "grew"} ${pct(rate)}`;

  const returned = fiscal.at(-1)?.[financial ? "roe" : "roce"];
  const capital = known(returned) ? shown(returned) : null;
  const tiny = known(quarterSales) && quarterSales > MOST_QUARTER;
  const quarter = known(quarterSales) && !tiny ? shown(quarterSales) : null;
  const paid = known(forwardPe) && forwardPe > 0 ? { pe: forwardPe, on: "expected" } : known(pe) && pe > 0 ? { pe, on: "past" } : null;
  const counted = profit ? Math.min(profit.rate, MOST_COUNTED) : null;
  const ratio = paid && counted !== null && counted > 0 ? Math.round(paid.pe / counted) / 100 : null;

  return [
    {
      id: "sales", pass: sales && sales.rate >= SALES_BAR,
      reason: sales ? `Sales ${moved(sales.rate)} ${sales.over}. The bar here is ${bar(SALES_BAR)}.` : "Yahoo Finance does not have two years of sales to compare.",
    },
    {
      id: "profit", pass: latestLoss ? false : profit && profit.rate >= PROFIT_BAR,
      reason: latestLoss ? "It made a loss in its latest year." : losses.length ? uneven : profit ? `Profit ${moved(profit.rate)} ${profit.over}. William O'Neil looked for ${bar(PROFIT_BAR)} or more.` : "Yahoo Finance does not have two years of profit to compare.",
    },
    {
      id: "speed", pass: quarter !== null && sales ? quarter > 0 && quarter >= sales.rate : null,
      reason: tiny ? "Sales in the same quarter a year earlier were too small to compare with."
        : quarter !== null && sales
        ? `Sales in the latest quarter ${moved(quarter)} on a year earlier, against ${sales.rate < 0 ? "a fall of " : ""}${pct(sales.rate)} ${sales.over}.${known(quarterProfit) && quarterProfit <= MOST_QUARTER ? ` Profit ${moved(quarterProfit)}.` : ""} One quarter can mislead.`
        : "There is no latest quarter to compare with its yearly growth.",
    },
    {
      id: "capital", pass: known(capital) ? capital >= CAPITAL_BAR : null,
      reason: known(capital)
        ? `Return on ${financial ? "equity" : "the capital it uses"} was ${capital < 0 ? "minus " : ""}${pct(capital)} in ${fiscal.at(-1)!.year}. The bar here is ${bar(CAPITAL_BAR)}: below it, growth costs a lot of money.`
        : "Its return on capital is not known.",
    },
    {
      id: "price", pass: latestLoss || (counted !== null && counted <= 0) ? false : ratio === null ? null : ratio <= 1,
      reason: latestLoss ? "It made a loss in its latest year, so there is no profit growth to pay for."
        : losses.length ? uneven
        : counted !== null && counted <= 0 ? "Profit has not grown, so the price is not backed by growth."
        : ratio === null ? "There is no P/E or profit growth to compare."
        : `P/E of ${paid!.pe.toFixed(1)} on ${paid!.on} earnings, over profit growth of ${pct(profit!.rate)}${profit!.rate > MOST_COUNTED ? `, counted as ${bar(MOST_COUNTED)}` : ""}, gives ${ratio.toFixed(2)}. 1 or less means the price is backed by growth.`,
    },
  ];
}

export function growthSummary(checks: GrowthCheck[]): string {
  const tried = checks.filter((c) => c.pass !== null);
  const met = tried.filter((c) => c.pass).length;
  if (!tried.length) return "None of these could be checked.";
  return `Meets ${met} of ${tried.length}${tried.length < checks.length ? ` that could be checked, out of ${checks.length}` : ""}.`;
}
