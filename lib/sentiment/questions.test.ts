import { test } from "node:test";
import assert from "node:assert/strict";
import { BY_CODE, PACKS, PILLARS, QUESTIONS, QUESTIONS_VERSION } from "./questions";

const core = new Set(QUESTIONS.map((q) => q.id));

test("pack question ids are unique and never reuse a core id", () => {
  const ids = Object.values(PACKS).flatMap((p) => p.adds.map((q) => q.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.filter((id) => core.has(id)), []);
});

test("every switched-off id is a core id", () => {
  const off = Object.values(PACKS).flatMap((p) => p.switchesOff);
  assert.deepEqual(off.filter((id) => !core.has(id)), []);
});

test("lender switches off revenue_growth, cash_conversion, debt_level, owner_yield", () => {
  assert.deepEqual(PACKS.lender.switchesOff, ["revenue_growth", "cash_conversion", "debt_level", "owner_yield"]);
});

test("valuation is its own area and the weights add up to 100", () => {
  assert.deepEqual(Object.fromEntries(PILLARS.map((p) => [p.id, p.weight])), {
    macro: 15, edge: 25, execution: 25, reality: 15, valuation: 20,
  });
  assert.equal(PILLARS.find((p) => p.id === "reality")!.label, "Financial health");
  assert.equal(QUESTIONS_VERSION, 3);
});

test("the valuation area asks the lens questions in order", () => {
  assert.deepEqual(QUESTIONS.filter((q) => q.pillar === "valuation").map((q) => q.id), [
    "valuation", "graham_value", "lynch_value", "buffett_quality", "owner_yield",
    "growth_upside", "own_history", "premium_justified", "margin_of_safety",
  ]);
});

test("code answers the figures questions; the AI answers the two judgment questions", () => {
  for (const q of QUESTIONS.filter((q) => q.pillar === "reality")) assert.ok(BY_CODE.has(q.id), q.id);
  for (const id of ["valuation", "graham_value", "lynch_value", "buffett_quality", "owner_yield", "growth_upside", "own_history", "pb_value"]) {
    assert.ok(BY_CODE.has(id), id);
  }
  assert.ok(!BY_CODE.has("premium_justified") && !BY_CODE.has("margin_of_safety"));
});

test("lenders get the price-to-book lens", () => {
  const pb = PACKS.lender.adds.find((q) => q.id === "pb_value");
  assert.deepEqual(pb && { pillar: pb.pillar, text: pb.text }, { pillar: "valuation", text: "Is the price-to-book fair for its return on equity?" });
});

