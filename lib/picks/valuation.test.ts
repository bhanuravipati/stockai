import assert from "node:assert/strict";
import { test } from "node:test";
import type { ValuationFacts, ViewId } from "./score-types";
import { basisOf, forAgent, gapText, leadersNote, noteFits, valuation, valuationSentence, valuationShort, whyPrice } from "./valuation";

const IDS: ViewId[] = ["industry", "leaders", "past", "business"];
const of = (...prices: number[]): ValuationFacts => ({
  price: 100, pricedAt: "2026-12-25T00:00:00Z", views: prices.map((price, i) => ({ id: IDS[i], price, basis: "" })),
  leaders: [], checks: [], assumes: null, analystTarget: null, cashRange: null,
});
const label = (facts?: ValuationFacts) => valuation(facts).label;

test("the middle viewpoint decides, once the gap is 25% and most agree", () => {
  const v = valuation(of(130, 140, 150));
  assert.deepEqual([v.label, v.fair, v.low, v.high, v.gap], ["underpriced", 140, 130, 150, 0.4]);
  assert.equal(label(of(125, 125)), "underpriced");
  assert.equal(label(of(124, 124)), "fair");
  assert.equal(label(of(80, 80)), "overpriced"); // the price is 25% above fair, the size the page shows
  assert.equal(label(of(81, 81)), "fair");
  assert.equal(label(of(75, 77, 90, 95)), "fair");
  assert.equal(label(of(60, 65, 70, 140)), "overpriced");
});

test("viewpoints that pull apart are said to disagree", () => {
  assert.equal(label(of(60, 98, 140)), "disagree");
  assert.equal(label(of(50, 60, 190, 200)), "disagree");
  assert.equal(label(of(79, 100, 126)), "disagree");
});

test("one viewpoint, or a report saved before valuations, cannot tell", () => {
  assert.equal(label(of(130)), "unknown");
  assert.equal(label(undefined), "unknown");
  assert.equal(valuation(of(130)).gap, null);
});

test("it says when only similar companies were compared", () => {
  assert.equal(valuation(of(130, 140)).onlyPeers, true);
  assert.equal(valuation(of(130, 140, 150)).onlyPeers, false);
});

test("the sentence says how much, and names a possible gain or fall only when the label does", () => {
  assert.equal(valuationSentence(of(132, 132)), "Underpriced: fair price ₹132, now ₹100. If the price reached it, that would be a 32% gain, before dividends.");
  assert.equal(valuationSentence(of(50, 50)), "Overpriced: ₹100 now, 100% above the fair price of ₹50. Reaching it would be a 50% fall.");
  for (const facts of [of(90, 90), of(60, 98, 140), of(130), undefined]) assert.doesNotMatch(valuationSentence(facts), /\b(gain|fall)\b/);
  assert.match(valuationSentence(of(90, 90)), /^Fairly priced: fair price ₹90, now ₹100\./);
  assert.match(valuationSentence(of(60, 98, 140)), /₹60 to ₹140/);
  assert.equal(valuationShort("overpriced", -0.2), "Overpriced 25%");
  assert.equal(valuationShort("underpriced", 0.32), "Underpriced 32%");
  assert.equal(valuationShort("disagree", 0.4), "Methods disagree");
});

test("the size of a gap is told one way everywhere", () => {
  assert.equal(gapText(1236 / 2180 - 1), "76% overpriced"); // as the sentence and the badge say
  assert.equal(gapText(0.32), "32% underpriced");
  assert.equal(gapText(-0.001), "about the same");
});

test("an explanation is shown only beside the valuation it was written for", () => {
  const facts = of(130, 134); // fair price 132
  const note = { label: "underpriced", fair: 132, price: 100 };
  assert.equal(noteFits(note, facts), true);
  assert.equal(noteFits({ ...note, fair: 132 * 1.01 }, facts), true);
  assert.equal(noteFits({ ...note, fair: 132 * 1.03 }, facts), false);
  assert.equal(noteFits({ ...note, label: "fair" }, facts), false);
  assert.equal(noteFits({ ...note, price: 75 }, facts), false, "it would quote an old price beside the new one");
  assert.equal(noteFits(null, facts), false);
  assert.equal(noteFits(note, undefined), false);
});

test("the agent is told what the page says, in the page's own words", () => {
  const told = forAgent(of(130, 134))!;
  assert.deepEqual([told.label, told.price], ["underpriced", 100]);
  assert.equal(told.summary, valuationSentence(of(130, 134)));
  assert.match(told.views[0].text, /₹130, 30% underpriced/);
  assert.equal(forAgent(of(130)), undefined);
});

test("it says why the top companies are not one of the ways of looking", () => {
  const leader = { symbol: "A", name: "A", forwardPe: 1, evToEbitda: 1, gap: null };
  const past = { ...of(130, 134), views: of(130, 134).views.map((v, i) => ({ ...v, id: (["industry", "past"] as const)[i] })) };
  assert.equal(leadersNote(of(130, 134)), null);
  assert.match(leadersNote(past)!, /fewer than three/);
  assert.match(leadersNote({ ...past, leaders: [leader, leader, leader] })!, /repeat/);
});

test("the page and the agent are both told how far another required return moves the business view", () => {
  const facts: ValuationFacts = { ...of(130, 134, 136, 455), cashRange: { low: 394, high: 536 } };
  const said = "At 14% it would be ₹394, at 12% ₹536.";
  assert.ok(basisOf(facts.views[3], facts).endsWith(said));
  assert.ok(!basisOf(facts.views[0], facts).includes("14%"));
  assert.ok(forAgent(facts)!.views[3].text.endsWith(said));
});

test("code says how many ways of looking agree, naming each and its gap", () => {
  assert.equal(whyPrice(of(50, 80, 40, 20))[0], "All four ways of looking say overpriced: its industry (100%), the top companies of its industry (25%), its own past (150%) and the business itself (400%).");
  assert.equal(whyPrice(of(50, 80, 131, 20))[0], "Three of the four ways of looking say overpriced: its industry (100%), the top companies of its industry (25%) and the business itself (400%). Its own past (31%) says underpriced.");
  assert.equal(whyPrice(of(150, 140, 100))[0], "Two of the three ways of looking say underpriced: its industry (50%) and the top companies of its industry (40%). Its own past is about the same as today's price.");
  assert.equal(whyPrice(of(50, 50))[0], "Both ways of looking say overpriced: its industry (100%) and the top companies of its industry (100%).");
  assert.equal(whyPrice(of(50, 200))[0], "One of the two ways of looking says overpriced: its industry (100%). The top companies of its industry (100%) say underpriced.");
  assert.equal(whyPrice(of(100, 100))[0], "Both ways of looking put the fair price about the same as today's.");
});

test("it says whether another required return would change the answer, and nothing where that is not known", () => {
  const at = (low: number, high: number) => whyPrice({ ...of(50, 50, 50, (low + high) / 2), cashRange: { low, high } }).join(" ");
  assert.match(at(20, 30), /The business itself stays below today's price whether investors want 12% or 14% a year\./);
  assert.match(at(120, 130), /stays above today's price/);
  assert.match(at(90, 110), /a close call: above today's price if investors want 12% a year, below it if they want 14%\./);
  assert.doesNotMatch(whyPrice(of(50, 50, 50, 50)).join(" "), /investors want/, "a bank has no such range");
});

test("it ends with what the price assumes, and stays silent without a fair price", () => {
  assert.equal(whyPrice({ ...of(50, 50), assumes: "Growth of 65%." }).at(-1), "Growth of 65%.");
  assert.deepEqual(whyPrice({ ...of(130), assumes: "Growth of 65%." }), []);
  assert.deepEqual(whyPrice(undefined), []);
});

test("a fair price is reconciled with ways of looking that all lean one way", () => {
  const said = "The middle of them is less than 25% from today's price, which is too close to call it either way.";
  assert.equal(whyPrice(of(128, 109, 114))[1], said);
  assert.ok(!whyPrice(of(130, 140)).includes(said) && !whyPrice(of(100, 100)).includes(said));
});
