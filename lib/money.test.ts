import assert from "node:assert/strict";
import { test } from "node:test";
import { statementRate, toCrore, trustedPb } from "./money";

const near = (actual: number | null, expected: number) => assert.ok(actual !== null && Math.abs(actual - expected) < 1e-6 * Math.max(1, Math.abs(expected)), `${actual} is not ${expected}`);

test("lakhs become crores", () => {
  near(toCrore("Rs 1,54,137 lakh"), 1541.37);
  near(toCrore(250, { unit: "₹ in lakhs" }), 2.5);
  near(toCrore("₹50 lacs"), 0.5);
});

test("dollars become rupees, then crores", () => {
  near(toCrore("$1.2 billion", { usdToInr: 90 }), 10_800);
  near(toCrore("US$ 331mn", { usdToInr: 93 }), 3078.3);
  near(toCrore(3_310_000_000, { unit: "USD", usdToInr: 93 }), 30_783);
});

test("dollars and lakhs together are both converted", () => near(toCrore("USD 5 lakh", { usdToInr: 90 }), 4.5));

test("amounts already in crores or plain rupees keep their value", () => {
  near(toCrore("₹26,680 crore"), 26_680);
  near(toCrore("1.5 lakh crore"), 150_000);
  near(toCrore(25_000_000), 2.5);
});

test("plural units are read too", () => {
  near(toCrore(250, { unit: "Rs. in millions" }), 25);
  near(toCrore("₹3 billions"), 300);
  near(toCrore("₹2 trillions"), 200_000);
});

test("losses stay negative", () => {
  near(toCrore("(1,200) lakhs"), -12);
  near(toCrore("-₹300 lakh"), -3);
  near(toCrore(-300, { unit: "lakh" }), -3);
});

test("anything it cannot be sure of gives null, never a wrong amount", () => {
  assert.equal(toCrore("$5 million"), null); // no exchange rate
  assert.equal(toCrore("$5 million", { usdToInr: 0 }), null);
  for (const text of ["€5 million", "A$5 million", "12%", "₹50 per share", "10-12 crore", "not found", ""]) assert.equal(toCrore(text, { usdToInr: 90 }), null, text);
  assert.equal(toCrore(NaN), null);
});

test("statements in the labelled currency use its exchange rate", () => {
  assert.equal(statementRate({ rate: 93, profit: 3.31e9, expectedProfit: 2.98e11 }), 93);
});

test("statements labelled dollars but holding rupees are left alone", () => {
  assert.equal(statementRate({ rate: 93, profit: 1.6642e11, expectedProfit: 1.79e11 }), 1);
});

test("without a profit to compare, the label is trusted", () => {
  assert.equal(statementRate({ rate: 93, profit: null, expectedProfit: 1e11 }), 93);
  assert.equal(statementRate({ rate: 93, profit: -5e9, expectedProfit: 1e11 }), 93);
  assert.equal(statementRate({ rate: 93, profit: 5e9, expectedProfit: null }), 93);
  assert.equal(statementRate({ rate: null, profit: 5e9, expectedProfit: 1e11 }), null);
  assert.equal(statementRate({ rate: 1, profit: 5e9, expectedProfit: 1e11 }), 1);
});

test("a rate too close to 1 cannot be told from a change in profit", () => {
  assert.equal(statementRate({ rate: 0.6, profit: 1e11, expectedProfit: 1e11 }), 0.6);
});

test("P/B is left out when it cannot be right beside the P/E and the return on equity", () => {
  assert.equal(trustedPb({ priceToBook: 1.12, peRatio: 63, roe: 0.233 }), undefined, "still on the shares before a split");
  assert.equal(trustedPb({ priceToBook: 60, peRatio: 20, roe: 0.15 }), undefined);
  assert.equal(trustedPb({ priceToBook: 4.32, peRatio: 42.8, roe: 0.133 }), 4.32);
  assert.equal(trustedPb({ priceToBook: 4.32 }), 4.32, "nothing to compare with");
  assert.equal(trustedPb({ priceToBook: 4.32, peRatio: 40, roe: -0.1 }), 4.32);
  assert.equal(trustedPb({ priceToBook: undefined, peRatio: 40, roe: 0.1 }), undefined);
});
