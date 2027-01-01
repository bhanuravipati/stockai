/**
 * The weighing scale: ₹100 of a company's price against what that ₹100 gets, by five plain measures. Pure and client-safe.
 * It is a way of looking, not our Fair Price: nothing here moves a score.
 */
import { isLender } from "../company-metrics";
import { formatPeerValue, getPeerColumn } from "../peer-columns";
import type { Explored } from "./explore";
import { outsideOf, ownBusiness } from "./own-profit";

export const PAID = 100;
/** One odd figure must not tip the scale alone. */
export const MOST_COUNTED = 250;
/** One measure is an opinion, not a weighing. */
export const LEAST_WEIGHTS = 2;
const LEVEL = 10;

export const WEIGHTS = {
  profit: "Its profit",
  assets: "What it owns",
  cash: "Its future cash",
  growth: "Its growth",
  past: "Its usual price",
} as const;
export type WeightId = keyof typeof WEIGHTS;
export const WEIGHT_IDS = Object.keys(WEIGHTS) as WeightId[];

export interface Weight {
  id: WeightId; label: string;
  /** In ₹ for each ₹100 paid. Null: not known. */
  worth: number | null;
  /** The same, held to the most that counts. */
  counted: number | null;
  says: string;
}
const known = (v: number | undefined | null): v is number => typeof v === "number" && Number.isFinite(v);
const say = (c: Explored, key: string) => formatPeerValue(getPeerColumn(key)!, c[key as keyof Explored] as number | undefined);

export function weightsOf(c: Explored): Weight[] {
  const lender = isLender(c.sector, c.industry);
  const loss = (c.netIncome ?? 0) < 0 || (c.peRatio ?? 1) < 0;
  /** A price so far above or below the usual, turned into what ₹100 would be at the usual one. */
  const usual = (gap: number | undefined) => (known(gap) && gap > -1 ? PAID / (1 + gap) : null);
  const make = (id: WeightId, worth: number | null, says: string, label: string = WEIGHTS[id]): Weight => ({ id, label, worth, counted: worth === null ? null : Math.min(MOST_COUNTED, Math.max(0, worth)), says: worth === null ? "We do not have the figures for this" : says });
  const outside = outsideOf(c);
  const own = ownBusiness(c);
  /** With all of its profit from outside, there is nothing of its own to weigh: 0, unless the figure was never known. */
  const of = (before: number | undefined, worth: number | null) => (outside >= 1 ? (known(before) ? 0 : null) : worth);
  const but = outside >= 1 ? ". But all its profit came from outside its business, so it weighs nothing" : outside ? ". Only the profit from its own business is counted" : "";
  // Yahoo leaves P/B blank when a company owes more than it owns.
  const noBook = known(c.priceToBook) ? c.priceToBook <= 0 : known(c.netWorth) && c.netWorth < 0;
  const fell = loss || (known(c.epsGrowth3y) && c.epsGrowth3y <= 0);
  const shrinks = fell || (known(own.epsGrowth3y) && own.epsGrowth3y <= 0);
  return [
    make("profit", loss ? 0 : of(c.peVsIndustry, usual(own.peVsIndustry)), loss ? "It makes a loss, so there is no profit to weigh" : `Its P/E is ${say(c, "peRatio")}, and ${say(c, "industryPe")} is usual in its industry${but}`),
    make("assets", noBook ? 0 : usual(c.pbVsIndustry), noBook ? "It owes more than it owns" : `Its P/B is ${say(c, "priceToBook")}, and ${say(c, "industryPb")} is usual in its industry`),
    make("cash", known(c.worthGap) ? PAID * (1 + c.worthGap) : null, lender ? "What its own money should earn for its owners, if they want 13% a year" : "What its future cash is worth today, if investors want 13% a year. A rough sum", lender ? "Its future earnings" : WEIGHTS.cash),
    make("growth", shrinks ? 0 : of(c.growthForPrice, known(own.growthForPrice) ? PAID * own.growthForPrice : null), shrinks ? (fell ? "Its profit for each share did not grow over three years" : "Without the profit from outside its business, it did not grow over three years") : `By Peter Lynch's rule a fair P/E equals yearly growth plus dividend${but}`),
    make("past", loss ? 0 : of(c.peVsPast, usual(own.peVsPast)), loss ? "It makes a loss, so its P/E says nothing" : `Its P/E against its own usual one: ${say(c, "peVsPast")}${but}`),
  ];
}

export interface Weighing {
  on: (Weight & { /** Its part of the pan, in ₹. */ part: number })[];
  /** What ₹100 gets, as the plain average of the weights that are on. */
  gets: number;
  side: "price" | "level" | "worth";
  /** The lowest and highest, when they are far apart. */
  apart: [Weight, Weight] | null;
}
/** Null with too few known figures to weigh. */
export function weigh(weights: Weight[], off: readonly string[] = []): Weighing | null {
  const used = weights.filter((w): w is Weight & { counted: number } => w.counted !== null && !off.includes(w.id));
  if (used.length < LEAST_WEIGHTS) return null;
  const on = used.map((w) => ({ ...w, part: w.counted / used.length }));
  const gets = on.reduce((sum, w) => sum + w.part, 0);
  const inOrder = [...used].sort((a, b) => a.counted - b.counted);
  const [low, high] = [inOrder[0], inOrder[inOrder.length - 1]];
  return { on, gets, side: gets > PAID + LEVEL ? "worth" : gets < PAID - LEVEL ? "price" : "level", apart: high.counted > 3 * low.counted && high.counted - low.counted > PAID ? [low, high] : null };
}
const STEEPEST = 0.2;
/** How far the beam turns, in radians. Below zero the right side, what you get, goes down. */
export const tiltOf = (gets: number) => Math.max(-STEEPEST, Math.min(STEEPEST, ((PAID - gets) / PAID) * 0.3)) || 0;

export const readOff = (text: string | null) => (text ?? "").split(",").filter((id): id is WeightId => (WEIGHT_IDS as string[]).includes(id));
