import assert from "node:assert/strict";
import { test } from "node:test";
import type { ValuationFacts, ViewId } from "./score-types";
import { forAgent, gapText, noteFits, valuation, valuationSentence, valuationShort } from "./valuation";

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
  assert.equal(label(of(75, 75)), "overpriced");
  assert.equal(label(of(70, 72, 90, 95)), "fair");
  assert.equal(label(of(60, 65, 70, 140)), "overpriced");
});

test("viewpoints that pull apart are said to disagree", () => {
  assert.equal(label(of(60, 98, 140)), "disagree");
  assert.equal(label(of(50, 60, 190, 200)), "disagree");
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
  for (const facts of [of(80, 80), of(60, 98, 140), of(130), undefined]) assert.doesNotMatch(valuationSentence(facts), /\b(gain|fall)\b/);
  assert.match(valuationSentence(of(80, 80)), /^Fairly priced: fair price ₹80, now ₹100\./);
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
  const note = { label: "underpriced", fair: 132 };
  assert.equal(noteFits(note, valuation(facts)), true);
  assert.equal(noteFits({ ...note, fair: 132 * 1.01 }, valuation(facts)), true);
  assert.equal(noteFits({ ...note, fair: 132 * 1.03 }, valuation(facts)), false);
  assert.equal(noteFits({ ...note, label: "fair" }, valuation(facts)), false);
  assert.equal(noteFits(null, valuation(facts)), false);
});

test("the agent is told what the page says, in the page's own words", () => {
  const told = forAgent(of(130, 134))!;
  assert.equal(told.label, "underpriced");
  assert.equal(told.summary, valuationSentence(of(130, 134)));
  assert.match(told.views[0].text, /₹130, 30% underpriced/);
  assert.equal(forAgent(of(130)), undefined);
});
