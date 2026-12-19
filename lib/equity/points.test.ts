import { test } from "node:test";
import assert from "node:assert/strict";
import { figuresIn, splitPoint } from "./points";

test("a point splits into its first sentence and the rest", () => {
  assert.deepEqual(splitPoint("Stage III loans rose to 3.87% of loan assets at Sep-26. They were 2.35% at Mar-26. That is a large rise."), {
    lead: "Stage III loans rose to 3.87% of loan assets at Sep-26.",
    rest: "They were 2.35% at Mar-26. That is a large rise.",
  });
});

test("a one-sentence point has no detail", () => {
  assert.deepEqual(splitPoint("We will open a plant in FY28."), { lead: "We will open a plant in FY28.", rest: "" });
  assert.deepEqual(splitPoint("  No full stop here  "), { lead: "No full stop here", rest: "" });
});

test("decimals, abbreviations and brackets do not end the first sentence", () => {
  assert.equal(splitPoint("Margin was 11.93% in Q2 vs. 12.66% a year earlier. Costs rose.").lead, "Margin was 11.93% in Q2 vs. 12.66% a year earlier.");
  assert.equal(splitPoint("Loans grew (see page 33, e.g. gold loans) by 50%. More follows.").lead, "Loans grew (see page 33, e.g. gold loans) by 50%.");
  assert.equal(splitPoint("Tata Capital Ltd. is cheaper. Others are not.").lead, "Tata Capital Ltd. is cheaper.");
});

test("question and exclamation marks end a sentence like a full stop", () => {
  assert.deepEqual(splitPoint("Is it cheap? Yes, against peers."), { lead: "Is it cheap?", rest: "Yes, against peers." });
});

test("figures are found, and periods, quarters and page numbers are not", () => {
  const text = "Stage II rose to INR Mn 234,667 at Sep-26 (3.87% of loans, 2.25 times cover) in Q2 FY27, page 33.";
  const found = figuresIn(text).filter((s) => s.figure).map((s) => s.text);
  assert.deepEqual(found, ["INR Mn 234,667", "3.87%", "2.25 times"]);
});

test("rupee amounts with units and the segments rebuild the text", () => {
  const text = "Profit rose to ₹10,590 Cr from INR 5,332.9 Cr, with debt at 4.01x and a fall of -0.34 %.";
  const parts = figuresIn(text);
  assert.equal(parts.map((s) => s.text).join(""), text);
  assert.deepEqual(parts.filter((s) => s.figure).map((s) => s.text), ["₹10,590 Cr", "INR 5,332.9 Cr", "4.01x", "-0.34 %"]);
});

test("text with no figures is one plain segment", () => {
  assert.deepEqual(figuresIn("Management is confident."), [{ text: "Management is confident.", figure: false }]);
  assert.deepEqual(figuresIn(""), []);
});
