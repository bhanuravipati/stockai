/**
 * What a company earns by its own business. Selling land or shares can fill a year's profit, and then it looks cheap,
 * growing and good at once. The Towers and the scale both read a company through here. Pure and client-safe.
 */
import type { Explored } from "./explore";

/** Up to this part of the profit from outside the business is usual, and nothing is changed. */
const MUCH = 1 / 3;
const known = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** The part of last year's profit before tax from outside the business, or 0 when it is small. Interest and gains are the business of finance companies. */
export const outsideOf = (c: Explored): number => (c.sector !== "Financial Services" && known(c.otherIncomeShare) && c.otherIncomeShare > MUCH ? c.otherIncomeShare : 0);

/** The figures needed to work this out, besides those it corrects. */
export const OWN_KEYS = ["otherIncomeShare", "peRatio", "roe", "roce", "ebit", "interestExpense", "epsGrowth3y"];

const seen = new WeakMap<Explored, Explored>();
/**
 * The same company with only its own business's profit in every figure made from profit. A P/E below zero means there is none, as for a loss.
 * We know the outside part of last year only, so in an average of three years that one year is corrected.
 */
export function ownBusiness(c: Explored): Explored {
  const outside = outsideOf(c);
  if (!outside) return c;
  const before = seen.get(c);
  if (before) return before;

  const keep = 1 - outside;
  // Profit before interest is larger than profit before tax, so the outside part is a smaller share of it.
  const keepEbit = known(c.ebit) && c.ebit > 0 ? 1 - (outside * (c.ebit - (c.interestExpense ?? 0))) / c.ebit : keep;
  const on = (v: number | undefined, change: (v: number) => number) => (known(v) ? change(v) : v);
  const pe = c.peRatio;
  const g = c.epsGrowth3y;
  const peOwn = on(pe, (v) => (keep > 0 ? v / keep : -1));
  const gOwn = on(g, (v) => (keep > 0 && v > -1 ? (1 + v) * Math.cbrt(keep) - 1 : -1));
  const grows = known(peOwn) && peOwn > 0 && known(gOwn) && gOwn > 0;
  const own: Explored = {
    ...c,
    peRatio: peOwn,
    epsGrowth3y: gOwn,
    peAverage3y: on(c.peAverage3y, (v) => { const earned = 1 / v - (known(pe) && pe > 0 ? outside / (3 * pe) : 0); return earned > 0 ? 1 / earned : -1; }),
    peVsIndustry: keep > 0 ? on(c.peVsIndustry, (v) => (1 + v) / keep - 1) : undefined,
    peVsPast: keep > 0 ? on(c.peVsPast, (v) => (1 + v) / keep - 1) : undefined,
    evToEbit: on(c.evToEbit, (v) => (keepEbit > 0 ? v / keepEbit : -1)),
    pegReal: grows ? on(c.pegReal, () => peOwn! / (100 * gOwn!)) : undefined,
    // Growth plus dividend, over the P/E: the dividend stays as it is.
    growthForPrice: grows ? on(c.growthForPrice, (v) => (v * pe! + 100 * (gOwn! - g!)) / peOwn!) : undefined,
    grahamUpside: on(c.grahamUpside, (v) => (1 + v) * Math.sqrt(Math.max(0, keep)) - 1),
    roe: on(c.roe, (v) => v * keep),
    roe3y: on(c.roe3y, (v) => v - (outside * Math.max(0, c.roe ?? v)) / 3),
    lowestRoe4y: on(c.lowestRoe4y, (v) => Math.min(v, known(c.roe) ? c.roe * keep : v)),
    roce: on(c.roce, (v) => v * keepEbit),
    roce3y: on(c.roce3y, (v) => v - ((1 - keepEbit) * Math.max(0, c.roce ?? v)) / 3),
    lowestRoce4y: on(c.lowestRoce4y, (v) => Math.min(v, known(c.roce) ? c.roce * keepEbit : v)),
    interestCover: on(c.interestCover, (v) => v * keepEbit),
  };
  seen.set(c, own);
  return own;
}
