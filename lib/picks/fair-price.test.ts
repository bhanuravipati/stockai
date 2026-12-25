import assert from "node:assert/strict";
import { test } from "node:test";
import { bookValue, cashValue, growthAssumed, investorChecks, ownPast } from "./fair-price";

test("own past: the usual P/E on today's earnings, with three profitable years or more", () => {
  assert.equal(ownPast(10, [20, 30, 40]), 300);
  assert.equal(ownPast(10, [20, 30]), null);
  assert.equal(ownPast(-2, [20, 30, 40]), null);
  assert.equal(ownPast(null, [20, 30, 40]), null);
});

test("cash value needs three straight years of free cash flow", () => {
  assert.equal(cashValue({ yearly: [5, -1, 6], growth: 0.1 }), null);
  assert.equal(cashValue({ yearly: [5, 6], growth: 0.1 }), null);
  assert.ok(cashValue({ yearly: [-9, 5, 5, 5], growth: 0.1 })! > 0); // only the last three count
});

test("cash value: steady 6% growth is the plain perpetuity", () => {
  assert.ok(Math.abs(cashValue({ yearly: [5, 5, 5], growth: 0.06 })! - (5 * 1.06) / (0.13 - 0.06)) < 1e-9);
  const at = (required: number) => cashValue({ yearly: [5, 5, 5], growth: 0.1, required })!;
  assert.ok(at(0.12) > at(0.13) && at(0.13) > at(0.14));
});

test("growth is held between 3% and 20%", () => {
  const at = (growth: number) => cashValue({ yearly: [5, 5, 5], growth });
  assert.equal(at(0.9), at(0.2));
  assert.equal(at(-0.5), at(0.03));
});

test("the growth a price assumes undoes the cash value", () => {
  const price = cashValue({ yearly: [5, 5, 5], growth: 0.08 })!;
  assert.ok(Math.abs(growthAssumed(price, [5, 5, 5])! - 0.08) < 0.001);
  assert.equal(growthAssumed(100, [5, -5, 5]), null);
});

test("book value is worth more only when it earns more than long-term growth", () => {
  assert.ok(Math.abs(bookValue(100, 0.2)! - 200) < 1e-9);
  assert.equal(bookValue(100, 0.05), null);
  assert.equal(bookValue(-10, 0.2), null);
  assert.equal(bookValue(100, null), null);
});

test("Graham, Lynch and Buffett each pass or fail, or say they do not apply", () => {
  const checks = (over: object) => Object.fromEntries(investorChecks({ price: 100, peRatio: 10, priceToBook: 1.5, roe: 0.2, debtToEquity: 10, profitGrowthYears: { rate: 0.12, years: 3 }, peerPeRatios: [], ...over }).map((c) => [c.id, c.pass]));
  assert.deepEqual(checks({}), { graham: true, lynch: true, buffett: true });
  assert.deepEqual(checks({ peRatio: 40, priceToBook: 9, roe: 0.08 }), { graham: false, lynch: false, buffett: false });
  assert.deepEqual(checks({ peRatio: undefined, roe: undefined }), { graham: null, lynch: null, buffett: null });
});
