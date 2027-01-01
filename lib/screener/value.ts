/**
 * Towers of value: what "a good price" means to different investors, as a few figures that each count for something. Pure and client-safe.
 * Every tower is worked out by code from the saved figures; there is no "true" price here, only one way of looking after another.
 */
import { isLender } from "../company-metrics";
import { formatChartValue, getPeerColumn, toChartValue } from "../peer-columns";
import type { Explored } from "./explore";
import { outsideOf, OWN_KEYS, ownBusiness } from "./own-profit";

/** What the investor wants of a figure, in the units shown on screen. */
export type Wants = { over: number } | { under: number }
  /** Among the best such part of all, as 0.2 for a fifth. */
  | { best: number }
  /** So many times the middle company: at most when low is good, at least when high is. */
  | { times: number };
export interface Block { key: string; /** 1 to 3: how much it counts. */ weight: number; wants?: Wants }
export interface Style {
  id: string; name: string;
  /** Their idea in a line. */
  idea: string;
  blocks: Block[];
  /** Where the figures come from, and where ours differ. */
  note: string;
  leavesOut?: { sectors: string[]; says: string };
}

const FINANCE = "Financial Services";
export const MOST_WEIGHT = 3;
export const MOST_BLOCKS = 6;

export const STYLES: Style[] = [
  { id: "balanced", name: "Balanced", idea: "A little of every meaning of cheap: profit, assets, cash, growth and what is usual in its industry.",
    blocks: [{ key: "evToEbitda", weight: 2 }, { key: "priceToBook", weight: 1 }, { key: "fcfYield3y", weight: 2 }, { key: "pegReal", weight: 1 }, { key: "peVsIndustry", weight: 2 }],
    note: "Our own mix. It sets no limits: each block only says how a company stands among the others." },
  { id: "graham", name: "Benjamin Graham", idea: "Pay little for steady profits and solid assets, so there is room to be wrong.",
    blocks: [{ key: "peAverage3y", weight: 3, wants: { under: 15 } }, { key: "priceToBook", weight: 3, wants: { under: 1.5 } }, { key: "currentRatio", weight: 2, wants: { over: 2 } }, { key: "profitableYears", weight: 2, wants: { over: 3 } }, { key: "dividendYield", weight: 1, wants: { over: 0 } }, { key: "epsGrowth3y", weight: 1, wants: { over: 3 } }],
    note: "From his tests for a careful investor in The Intelligent Investor. He asked for ten years of profit and twenty of dividends; we have four years of profit and today's dividend. His growth of a third in ten years is about 3% a year." },
  { id: "buffett", name: "Warren Buffett", idea: "A fine business, with little debt, for less than the cash it should bring in.",
    blocks: [{ key: "worthGap", weight: 3, wants: { over: 0 } }, { key: "roe3y", weight: 3, wants: { over: 20 } }, { key: "lowestRoe4y", weight: 2, wants: { over: 15 } }, { key: "debtToEquity", weight: 2, wants: { under: 0.5 } }, { key: "cashToProfit3y", weight: 1, wants: { over: 80 } }],
    note: "Returns of 20% on average and never under 15% are from a study he praised in his 1987 letter, over ten years; we have three and four. He gives no number for debt or cash: 0.5 and 80% are ours. The worth of its cash is our own sum, with a wanted return of 13% a year. A sum cannot judge a lasting advantage or the managers, which matter most to him." },
  { id: "lynch", name: "Peter Lynch", idea: "Fast growth that the price has not caught up with.",
    blocks: [{ key: "growthForPrice", weight: 3, wants: { over: 1.5 } }, { key: "epsGrowth3y", weight: 2, wants: { over: 20 } }, { key: "debtToEquity", weight: 2, wants: { under: 0.25 } }, { key: "pegReal", weight: 1, wants: { under: 1 } }],
    note: "Growth plus dividend, over the P/E: to him under 1 was poor, 1.5 fine and 2 what he looked for. He liked growth of 20% to 25%, and growth much faster than that seldom lasts. We use growth of the last three years." },
  { id: "greenblatt", name: "Joel Greenblatt", idea: "Good companies at low prices, by two figures only.",
    blocks: [{ key: "evToEbit", weight: 3 }, { key: "roce", weight: 3 }],
    leavesOut: { sectors: [FINANCE, "Utilities"], says: "Finance companies and utilities are left out, as he does" },
    note: "His magic formula adds up two places in a list and sets no limits. He counts only working capital and fixed assets as capital; our ROCE counts all assets less what is due within a year." },
  { id: "neff", name: "John Neff", idea: "Unloved companies with a low P/E, steady growth and a dividend.",
    blocks: [{ key: "growthForPrice", weight: 3, wants: { times: 2 } }, { key: "peRatio", weight: 3, wants: { times: 0.6 } }, { key: "epsGrowth3y", weight: 2, wants: { over: 7 } }, { key: "dividendYield", weight: 1, wants: { over: 0 } }, { key: "positiveFcfYears", weight: 1, wants: { over: 2 } }],
    note: "He wanted a P/E 40% to 60% under the market's, and growth plus dividend for the price at twice the market's. The market here is the middle company on your screen. Above 0% dividend and three years of free cash are our reading." },
  { id: "dreman", name: "David Dreman", idea: "Buy what others avoid: the cheapest fifth of the market.",
    blocks: [{ key: "peRatio", weight: 3, wants: { best: 0.2 } }, { key: "priceToCashFlow", weight: 3, wants: { best: 0.2 } }, { key: "priceToBook", weight: 3, wants: { best: 0.2 } }, { key: "dividendYield", weight: 3, wants: { best: 0.2 } }],
    note: "He looked for companies in the cheapest fifth on at least two of these four, and then checked that they were sound. The fifth is counted among the companies on your screen." },
  { id: "smith", name: "Terry Smith", idea: "Only good companies, at a price that is not too high.",
    blocks: [{ key: "roce3y", weight: 3 }, { key: "grossMargin", weight: 1 }, { key: "operatingMargin", weight: 1 }, { key: "cashToProfit3y", weight: 2 }, { key: "interestCover", weight: 1 }, { key: "fcfYield3y", weight: 2 }],
    leavesOut: { sectors: [FINANCE], says: "Finance companies are left out: these figures say little about them" },
    note: "The figures his Fundsmith letters report each year for its companies. The letters set no limits, so neither do we. How much each one counts is our choice." },
  { id: "agrawal", name: "Raamdeo Agrawal", idea: "Quality, growth and staying power, at a fair price (QGLP).",
    blocks: [{ key: "roe3y", weight: 3, wants: { over: 15 } }, { key: "epsGrowth3y", weight: 2, wants: { over: 15 } }, { key: "lowestRoe4y", weight: 2, wants: { over: 15 } }, { key: "pegReal", weight: 3, wants: { under: 1 } }],
    note: "Return on equity over 15% and a PEG under 1 are from Motilal Oswal's yearly wealth studies. They use growth expected in the next five years; we use the last three. 15% growth, and the worst year for staying power, are ours." },
  { id: "mukherjea", name: "Saurabh Mukherjea", idea: "Clean, steady growers to hold for ten years (Coffee Can).",
    blocks: [{ key: "lowestRoce4y", weight: 3, wants: { over: 15 } }, { key: "lowestSalesGrowth3y", weight: 3, wants: { over: 10 } }],
    note: "Return on capital over 15% and sales growth over 10% in every one of ten years; we can check four and three. For banks and lenders: return on equity and loan growth over 15%. It does not look at the price at all, so a tall tower here can be a dear company." },
];

/** What a lender is asked instead. Null: nothing, as the figure means little for it. */
const FOR_LENDERS: Record<string, { key: string; wants?: Wants } | null> = {
  evToEbitda: { key: "peRatio" }, evToEbit: null, fcfYield3y: { key: "dividendYield" }, priceToCashFlow: null, currentRatio: null, debtToEquity: null, cashToProfit3y: null,
  positiveFcfYears: null, interestCover: null, grossMargin: null, operatingMargin: null, roce: { key: "roe" }, roce3y: { key: "roe3y" },
  lowestRoce4y: { key: "lowestRoe4y", wants: { over: 15 } }, lowestSalesGrowth3y: { key: "loanGrowth1y", wants: { over: 15 } },
};

/** What a person may put in a tower of their own, by meaning. */
export const CHOICES: { label: string; keys: string[] }[] = [
  { label: "Cheap for its profit", keys: ["peRatio", "peAverage3y", "evToEbitda", "evToEbit"] },
  { label: "Cheap for what it owns", keys: ["priceToBook", "grahamUpside"] },
  { label: "Cheap for its cash", keys: ["fcfYield3y", "priceToCashFlow", "worthGap"] },
  { label: "Cheap for its growth", keys: ["pegReal", "growthForPrice"] },
  { label: "Cheaper than usual", keys: ["peVsIndustry", "pbVsIndustry", "peVsPast"] },
  { label: "Pays a dividend", keys: ["dividendYield", "dividendGrowth3y"] },
  { label: "Earns well", keys: ["roe", "roe3y", "lowestRoe4y", "roce", "roce3y", "lowestRoce4y", "grossMargin", "operatingMargin"] },
  { label: "Grows", keys: ["salesGrowth3y", "epsGrowth3y", "bookValueGrowth3y", "lowestSalesGrowth3y"] },
  { label: "Stands firmly", keys: ["debtToEquity", "currentRatio", "interestCover", "cashToProfit3y", "profitableYears", "positiveFcfYears", "piotroski"] },
];
const ALLOWED = new Set([...CHOICES.flatMap((c) => c.keys), ...STYLES.flatMap((s) => s.blocks.map((b) => b.key))]);
/** Low is good, also where the column itself leaves that open. */
const LOW = new Set(["peRatio", "peAverage3y", "evToEbitda", "evToEbit", "priceToBook", "priceToCashFlow", "pegReal", "peVsIndustry", "pbVsIndustry", "peVsPast", "debtToEquity"]);
/** A price over something: with nothing there to divide by, there is no such figure, and that is not cheap. */
const OVER_PROFIT = new Set(["peRatio", "peAverage3y", "evToEbitda", "evToEbit", "peVsIndustry", "peVsPast"]);
const OVER_GROWTH = new Set(["pegReal", "growthForPrice"]);
const NOT_BELOW_ZERO = new Set(["peRatio", "peAverage3y", "evToEbitda", "evToEbit", "priceToBook", "priceToCashFlow", "pegReal"]);

export const styleOf = (id: string | null): Style => STYLES.find((s) => s.id === id) ?? STYLES[0];

/* ---- The mix in the link: key:weight,key:weight ---- */

export const writeMix = (blocks: Block[]) => blocks.map((b) => `${b.key}:${b.weight}`).join(",");
/** The style's blocks as the person changed them; the style's own when the text says nothing useful. */
export function readMix(text: string | null, style: Style): Block[] {
  const found = new Map<string, number>();
  for (const part of (text ?? "").split(",")) {
    const [key, weight] = part.split(":");
    if (ALLOWED.has(key) && /^[0-3]$/.test(weight ?? "")) found.set(key, Number(weight));
  }
  if (![...found.values()].some(Boolean)) return style.blocks;
  return [...found].slice(0, MOST_BLOCKS).map(([key, weight]) => ({ key, weight, wants: style.blocks.find((b) => b.key === key)?.wants }));
}

/* ---- The towers ---- */

export interface Part {
  /** The block it belongs to, which may be another figure than the one read. */
  block: string;
  /** The figure read: a lender may be asked something else. */
  key: string;
  /** Its height, out of 100 for the whole tower. */
  height: number;
  /** Better than this part of the others, 0 to 1. */
  place: number;
  /** Null when the style sets no limit. */
  meets: boolean | null;
  /** In units shown. Null: a loss or no growth, so there is no such figure. */
  value: number | null;
  wants: string | null;
}
export interface Tower { company: Explored; total: number; parts: Part[]; /** Blocks we have no figure for. */ missing: string[]; rank: number; flags: string[] }
/** With less than this part of the weight known, a tower would say more than we know. */
const LEAST_KNOWN = 0.7;

const shown = (c: Explored, key: string) => toChartValue(getPeerColumn(key)!, c[key as keyof Explored] as number | undefined);
const lender = (c: Explored) => isLender(c.sector, c.industry);

type Read = number | "none" | null;
/** "none": it lost money or did not grow, which is an answer. Null: not known. */
function read(company: Explored, key: string): Read {
  const c = ownBusiness(company);
  const v = shown(c, key);
  const noProfit = (c.netIncome ?? 0) < 0 || (c.peRatio ?? 1) < 0;
  if (OVER_PROFIT.has(key) && noProfit) return "none";
  if (OVER_GROWTH.has(key) && (noProfit || (c.epsGrowth3y ?? 1) <= 0)) return "none";
  if (v === null) return null;
  return NOT_BELOW_ZERO.has(key) && v <= 0 ? "none" : v;
}

interface Scale { sorted: number[]; middle: number }
function scaleOf(companies: Explored[], key: string): Scale {
  const sorted = companies.map((c) => read(c, key)).filter((v): v is number => typeof v === "number").sort((a, b) => a - b);
  return { sorted, middle: sorted[sorted.length >> 1] ?? 0 };
}
/** The first place in the sorted list at or, with `after`, past v. */
function spot(sorted: number[], v: number, after = false): number {
  let [low, high] = [0, sorted.length];
  while (low < high) { const mid = (low + high) >> 1; if (sorted[mid] < v || (after && sorted[mid] === v)) low = mid + 1; else high = mid; }
  return low;
}
function placeOf(scale: Scale, key: string, v: number): number {
  const n = scale.sorted.length;
  if (n < 2) return 1;
  const below = (spot(scale.sorted, v) + spot(scale.sorted, v, true) - 1) / 2 / (n - 1);
  return LOW.has(key) ? 1 - below : below;
}
function limitOf(wants: Wants, key: string, scale: Scale): { over: number } | { under: number } | null {
  if ("times" in wants) return LOW.has(key) ? { under: scale.middle * wants.times } : { over: scale.middle * wants.times };
  return "best" in wants ? null : wants;
}
function meets(wants: Wants, key: string, v: number, place: number, scale: Scale): boolean {
  if ("best" in wants) return place >= 1 - wants.best;
  const limit = limitOf(wants, key, scale)!;
  return "over" in limit ? v > limit.over : v < limit.under;
}
export function wantsText(wants: Wants | undefined, key: string, companies: Explored[] | Scale): string | null {
  if (!wants) return null;
  if ("best" in wants) return `the ${LOW.has(key) ? "lowest" : "highest"} ${wants.best === 0.2 ? "fifth" : `${Math.round(wants.best * 100)}%`}`;
  const limit = limitOf(wants, key, Array.isArray(companies) ? scaleOf(companies, key) : companies)!;
  const say = (v: number) => formatChartValue(getPeerColumn(key)!, v).replace(/^\+/, "");
  return "over" in limit ? `over ${say(limit.over)}` : `under ${say(limit.under)}`;
}

/** Why a low price may have its reasons. */
export function flagsOf(c: Explored): string[] {
  const out: string[] = [];
  const at = (key: string) => shown(c, key);
  if ((c.netIncome ?? 0) < 0) out.push("It lost money in the last 12 months");
  const outside = outsideOf(c);
  if (outside) out.push(outside >= 1 ? "All its profit came from outside its business, so none of it is counted" : "Over a third of its profit came from outside its business, so only the rest is counted");
  if ((at("epsGrowth3y") ?? 0) < 0) out.push("Profit for each share fell over three years");
  if (!lender(c)) {
    if ((at("debtToEquity") ?? 0) > 1.5) out.push("It owes more than 1.5 times the owners' money");
    if ((at("cashToProfit3y") ?? 100) < 50) out.push("Less than half of its profit came in as cash over three years");
  }
  return out;
}

/** Tallest first. A block is over half its height only when the figure meets the style's limit; the rest says how it stands among the others. */
export function towers(companies: Explored[], blocks: Block[], style?: Style): Tower[] {
  const used = blocks.filter((b) => b.weight > 0);
  const inside = style?.leavesOut ? companies.filter((c) => !style.leavesOut!.sectors.includes(c.sector)) : companies;
  const scales = new Map<string, Scale>();
  const scale = (key: string) => { if (!scales.has(key)) scales.set(key, scaleOf(inside, key)); return scales.get(key)!; };
  const texts = new Map<string, string | null>();
  const say = (wants: Wants | undefined, key: string) => { const id = `${key} ${JSON.stringify(wants)}`; if (!texts.has(id)) texts.set(id, wantsText(wants, key, scale(key))); return texts.get(id)!; };
  const all = inside.flatMap((company): Omit<Tower, "rank">[] => {
    const missing: string[] = [];
    const known: { part: Part; weight: number; share: number }[] = [];
    for (const b of used) {
      const other = lender(company) && b.key in FOR_LENDERS ? FOR_LENDERS[b.key] : undefined;
      const key = other === undefined ? b.key : other?.key;
      const v = key ? read(company, key) : null;
      if (!key || v === null) { missing.push(b.key); continue; }
      const wants = other && b.wants ? other.wants : b.wants;
      const place = v === "none" ? 0 : placeOf(scale(key), key, v);
      const ok = v === "none" ? (wants ? false : null) : wants ? meets(wants, key, v, place, scale(key)) : null;
      known.push({ weight: b.weight, share: ok === null ? place : (ok ? 0.5 : 0) + place / 2, part: { block: b.key, key, height: 0, place, meets: ok, value: v === "none" ? null : v, wants: say(wants, key) } });
    }
    const weight = known.reduce((sum, k) => sum + k.weight, 0);
    if (!weight || weight < LEAST_KNOWN * used.reduce((sum, b) => sum + b.weight, 0)) return [];
    const parts = known.map((k) => ({ ...k.part, height: (100 * k.weight * k.share) / weight }));
    return [{ company, parts, missing, total: parts.reduce((sum, p) => sum + p.height, 0), flags: flagsOf(company) }];
  });
  return all.sort((a, b) => b.total - a.total || (b.company.marketCap ?? 0) - (a.company.marketCap ?? 0)).map((t, i) => ({ ...t, rank: i + 1 }));
}

/** Every figure any tower may read, so that changing the mix needs no new request. */
export const valueKeys = (blocks: { key: string }[]) => [...new Set(["marketCap", "netIncome", "peRatio", "epsGrowth3y", "debtToEquity", "cashToProfit3y", ...OWN_KEYS, ...blocks.flatMap((b) => [b.key, FOR_LENDERS[b.key]?.key ?? b.key])])];
/** What the weighing scale reads besides (`scale.ts`). */
const SCALE_KEYS = ["industryPe", "peVsIndustry", "industryPb", "pbVsIndustry", "priceToBook", "worthGap", "growthForPrice", "peVsPast", "netWorth"];
export const VALUE_KEYS = [...new Set([...valueKeys([...ALLOWED].map((key) => ({ key }))), ...SCALE_KEYS])];
