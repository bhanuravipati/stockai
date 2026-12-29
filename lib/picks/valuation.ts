/** Is the share over or underpriced, and by how much. Worked out from the saved figures when shown. Pure and client-safe. */
import { formatINR } from "@/lib/format";
import { median } from "@/lib/sentiment/numbers";
import type { ValuationFacts, ViewId } from "./score-types";
import type { CompanyInput } from "./types";

export type ValuationLabel = "underpriced" | "fair" | "overpriced" | "disagree" | "unknown";

export const VALUATION_LABELS: Record<ValuationLabel, string> = {
  underpriced: "Underpriced",
  fair: "Fairly priced",
  overpriced: "Overpriced",
  disagree: "Methods disagree",
  unknown: "Can't tell",
};

export const VIEW_LABELS: Record<ViewId, string> = {
  industry: "Its industry",
  leaders: "Top companies of its industry",
  past: "Its own past",
  business: "The business itself",
};

/** A judgement, not proven: even the best single method misses the price of an Indian company by 35%. */
const CLEAR_GAP = 0.25;
const MIN_VIEWS = 2;
const exact = (n: number) => Math.round(n * 1e9) / 1e9;

/** How far the price is from fair: under by what it could gain, over by what is paid above it. The label uses the same number the page shows. */
const size = (gap: number) => exact(gap < 0 ? 1 / (1 + gap) - 1 : gap);

export interface Valuation {
  label: ValuationLabel;
  /** The middle viewpoint. */
  fair: number | null;
  low: number | null;
  high: number | null;
  /** Fair price over today's price, less 1: 0.3 means the fair price is 30% higher. */
  gap: number | null;
  onlyPeers: boolean;
}

export function valuation(facts: ValuationFacts | undefined): Valuation {
  const prices = facts?.views.map((v) => v.price) ?? [];
  if (!facts || !(facts.price > 0) || prices.length < MIN_VIEWS) return { label: "unknown", fair: null, low: null, high: null, gap: null, onlyPeers: false };

  const fair = median(prices);
  const gap = exact(fair / facts.price - 1);
  const gaps = prices.map((p) => exact(p / facts.price - 1));
  const agree = gaps.filter((g) => Math.sign(g) === Math.sign(gap)).length > gaps.length / 2;
  const clear = size(gap) >= CLEAR_GAP;
  const split = gaps.some((g) => g > 0 && size(g) >= CLEAR_GAP) && gaps.some((g) => g < 0 && size(g) >= CLEAR_GAP);
  const label = clear && agree ? (gap > 0 ? "underpriced" : "overpriced") : clear || split ? "disagree" : "fair";
  return {
    label, fair, gap, low: Math.min(...prices), high: Math.max(...prices),
    onlyPeers: facts.views.every((v) => v.id === "industry" || v.id === "leaders"),
  };
}

export const rupees = (n: number) => formatINR(n, { decimals: n >= 100 || Number.isInteger(n) ? 0 : 2 });
const percent = (n: number) => `${Math.round(Math.abs(n) * 100)}%`;

export const gapText = (gap: number): string => (Math.round(size(gap) * 100) === 0 ? "about the same" : `${percent(size(gap))} ${gap > 0 ? "underpriced" : "overpriced"}`);

/** For a badge: "Underpriced 32%", where the size is known and means something. */
export const valuationShort = (label: ValuationLabel, gap: number | null): string =>
  gap !== null && (label === "underpriced" || label === "overpriced") ? `${VALUATION_LABELS[label]} ${percent(size(gap))}` : VALUATION_LABELS[label];

export function valuationSentence(facts: ValuationFacts | undefined): string {
  const { label, fair, low, high, gap } = valuation(facts);
  if (!facts || fair === null || gap === null) return "Can't tell: too few figures to work out a fair price.";
  const now = rupees(facts.price);
  switch (label) {
    case "underpriced":
      return `Underpriced: fair price ${rupees(fair)}, now ${now}. If the price reached it, that would be a ${percent(gap)} gain, before dividends.`;
    case "overpriced":
      return `Overpriced: ${now} now, ${percent(size(gap))} above the fair price of ${rupees(fair)}. Reaching it would be a ${percent(gap)} fall.`;
    case "disagree":
      return `Methods disagree: they say anything from ${rupees(low!)} to ${rupees(high!)}, against ${now} now, so no fair price is given.`;
    default:
      return `Fairly priced: fair price ${rupees(fair)}, now ${now}. The difference is too small to mean much.`;
  }
}

/** What a viewpoint rests on, with how far another required return would move it. */
export const basisOf = ({ id, basis }: ValuationFacts["views"][number], { cashRange }: ValuationFacts): string =>
  id === "business" && cashRange ? `${basis} At 14% it would be ${rupees(cashRange.low)}, at 12% ${rupees(cashRange.high)}.` : basis;

const SPOKEN: Record<ViewId, string> = { industry: "its industry", leaders: "the top companies of its industry", past: "its own past", business: "the business itself" };
const COUNT = ["no", "one", "two", "three", "four"];
const list = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]);
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** How many ways of looking agree, named with their gaps, so no count or figure is left to the AI. */
function agreement({ price, views }: ValuationFacts): string {
  const all = views.map((v) => ({ id: v.id, gap: v.price / price - 1 }));
  const same = all.filter((v) => Math.round(size(v.gap) * 100) === 0);
  const [most, rest] = [
    { word: "overpriced", of: all.filter((v) => v.gap < 0 && !same.includes(v)) },
    { word: "underpriced", of: all.filter((v) => v.gap > 0 && !same.includes(v)) },
  ].sort((a, b) => b.of.length - a.of.length);
  const every = all.length === 2 ? "Both ways" : `All ${COUNT[all.length]} ways`;
  if (!most.of.length) return `${every} of looking put the fair price about the same as today's.`;

  const named = (group: typeof all) => list(group.map((v) => `${SPOKEN[v.id]} (${percent(size(v.gap))})`));
  const plural = (group: typeof all) => group.length > 1 || group[0].id === "leaders";
  const who = most.of.length === all.length ? `${every} of looking say` : `${capital(COUNT[most.of.length])} of the ${COUNT[all.length]} ways of looking ${most.of.length > 1 ? "say" : "says"}`;
  const said = [`${who} ${most.word}: ${named(most.of)}.`];
  if (rest.of.length) said.push(`${capital(named(rest.of))} ${plural(rest.of) ? "say" : "says"} ${rest.word}.`);
  if (same.length) said.push(`${capital(list(same.map((v) => SPOKEN[v.id])))} ${plural(same) ? "are" : "is"} about the same as today's price.`);
  return said.join(" ");
}

/** Why the price looks this way, or nothing when there is no fair price. */
export function whyPrice(facts: ValuationFacts | undefined): string[] {
  if (!facts || valuation(facts).label === "unknown") return [];
  const { price, cashRange, assumes } = facts;
  const lines = [agreement(facts)];
  if (valuation(facts).label === "fair" && gapText(valuation(facts).gap!) !== "about the same") lines.push("The middle of them is less than 25% from today's price, which is too close to call it either way.");
  if (cashRange) {
    const [low, high] = [cashRange.low >= price, cashRange.high >= price];
    lines.push(low === high
      ? `The business itself stays ${low ? "above" : "below"} today's price whether investors want 12% or 14% a year.`
      : "The business itself is a close call: above today's price if investors want 12% a year, below it if they want 14%.");
  }
  return assumes ? [...lines, assumes] : lines;
}

/** What the agent that doubts it is given: the page's own words, so the two cannot differ. */
export function forAgent(facts: ValuationFacts): CompanyInput["valuation"] {
  const { label, fair } = valuation(facts);
  if (label === "unknown") return undefined;
  return {
    label, fair, price: facts.price, summary: valuationSentence(facts), assumes: facts.assumes,
    views: facts.views.map((v) => ({ id: `view_${v.id}`, text: `${VIEW_LABELS[v.id]}: ${rupees(v.price)}, ${gapText(v.price / facts.price - 1)}. ${basisOf(v, facts)}` })),
  };
}

const SAME_PRICE = 0.02;

const near = (a: number, b: number) => Math.abs(a / b - 1) <= SAME_PRICE;

/** Research is used again for a week at new prices, when its explanation may be about another valuation or quote an old price. */
export function noteFits(note: { label: string; fair: number | null; price: number } | null | undefined, facts: ValuationFacts | undefined): boolean {
  const { label, fair } = valuation(facts);
  return !!note && !!facts && note.label === label && note.fair !== null && fair !== null && near(note.fair, fair) && near(note.price, facts.price);
}

/** Why the top companies of the industry are not one of the ways of looking, or null when they are. */
export function leadersNote({ views, leaders }: ValuationFacts): string | null {
  if (views.some((v) => v.id === "leaders")) return null;
  return leaders.length < 3
    ? "Top companies of its industry are not counted here: we know fewer than three others."
    : "Top companies of its industry are not counted here: that would repeat the industry comparison, or too few of their figures are known.";
}
