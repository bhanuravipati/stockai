/** Turning money into rupees and crores. Pure and client-safe. */

const CRORE = 1e7;
const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const SCALES: [RegExp, number][] = [
  [/\b(?:lakh|lac)s?\s+(?:crores?|crs?)\b/i, 1e12],
  [/\b(?:crores?|crs?)\b/i, 1e7],
  [/\b(?:lakhs?|lacs?)\b/i, 1e5],
  [/\b(?:trillions?|tn)\b/i, 1e12],
  [/\b(?:billions?|bn)\b/i, 1e9],
  [/\b(?:millions?|mn)\b/i, 1e6],
  [/\b(?:thousands?)\b/i, 1e3],
];
const DOLLARS = /\bUS\s?\$|\$|\bUSD\b|\b(?:US\s+)?dollars?\b/i;
const RUPEES = /₹|\bINR\b|\bRs\b|\brupees?\b/i;

/**
 * An amount in ₹ crore, whatever it was written in: dollars are turned into rupees, and lakhs (or millions, billions) into crores.
 * The unit can be in the text ("Rs 1,54,137 lakh") or given beside a number (250, { unit: "₹ in lakhs" }); with no unit the amount is in rupees.
 * Null when it cannot be sure: another currency, a range, words it does not know, or dollars with no exchange rate.
 */
export function toCrore(amount: number | string, { unit = "", usdToInr = null }: { unit?: string; usdToInr?: number | null } = {}): number | null {
  let value: number;
  let words = unit;
  if (typeof amount === "number") value = amount;
  else {
    const found = amount.match(NUMBER) ?? [];
    if (found.length !== 1) return null;
    const minus = /\(\s*[^()]*\d[^()]*\)|[-−]\s*(?:₹|\$|Rs\.?)?\s*\d/i.test(amount);
    value = Number(found[0].replaceAll(",", "")) * (minus ? -1 : 1);
    words = `${amount.replace(NUMBER, " ")} ${unit}`;
  }
  if (!Number.isFinite(value)) return null;

  const scale = SCALES.find(([name]) => name.test(words));
  if (scale) words = words.replace(scale[0], " ");
  const dollars = DOLLARS.test(words);
  words = words.replace(dollars ? DOLLARS : RUPEES, " ").replace(/\bin\b/i, " ");
  if (/[^\s.,()\-−]/.test(words)) return null;
  if (dollars && !(usdToInr && usdToInr > 0)) return null;
  return (value * (scale?.[1] ?? 1) * (dollars ? usdToInr! : 1)) / CRORE;
}

/** Profit in the newest yearly statement that has one, in the statement's own currency. */
export const latestYearProfit = (rows: { date: string; periodType: string; netIncome?: number }[]): number | null =>
  rows.filter((r) => r.periodType === "annual" && Number.isFinite(r.netIncome)).sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.netIncome ?? null;

/** How far P/B may stand from P/E times return on equity, which it equals when all three are of the same date and shares. */
const PB_FITS = 3;

/** P/B, unless it cannot be right: just after a split Yahoo may still divide by the shares there were before it (Bosch: 1.1 instead of about 15). */
export function trustedPb({ priceToBook: pb, peRatio: pe, roe }: { priceToBook?: number | null; peRatio?: number | null; roe?: number | null }): number | undefined {
  if (!pb || !Number.isFinite(pb)) return undefined;
  if (pb < 0 || !pe || pe <= 0 || !roe || roe <= 0) return pb;
  const off = pb / (pe * roe);
  return off > PB_FITS || off < 1 / PB_FITS ? undefined : pb;
}

/** Below this, a wrong currency label looks the same as an ordinary change in profit. */
const CLEAR_RATE = 10;

/**
 * What turns a company's statements into rupees. Yahoo labels some companies' figures as dollars while their statements
 * are in rupees (HCL Technologies), so the latest yearly profit is compared with the one its market value and P/E imply; both of those are in rupees.
 */
export function statementRate({ rate, profit, expectedProfit }: { rate: number | null; profit: number | null | undefined; expectedProfit: number | null | undefined }): number | null {
  if (rate === null || rate < CLEAR_RATE || !profit || profit <= 0 || !expectedProfit || expectedProfit <= 0) return rate;
  const off = (value: number) => Math.abs(Math.log(value / expectedProfit));
  return off(profit) < off(profit * rate) ? 1 : rate;
}
