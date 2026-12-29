import assert from "node:assert/strict";
import { test } from "node:test";
import { growthChecks, growthSummary, type GrowthInput } from "./growth";

const year = (n: number, sales: number | null, profit: number | null, roce: number | null = 0.2) => ({ year: `FY${n}`, sales, profit, roe: 0.18, roce });
const input = (over: Partial<GrowthInput> = {}): GrowthInput => ({
  fiscal: [year(24, 100, 10), year(25, 130, 13), year(26, 169, 16.9)], financial: false, quarterSales: 0.35, quarterProfit: 0.4, pe: 40, forwardPe: 24, ...over,
});
const pass = (over: Partial<GrowthInput> = {}) => Object.fromEntries(growthChecks(input(over)).map((c) => [c.id, c.pass]));
const reason = (id: string, over: Partial<GrowthInput> = {}) => growthChecks(input(over)).find((c) => c.id === id)!.reason;

test("a company growing 30% a year and speeding up meets all five", () => {
  assert.deepEqual(pass(), { sales: true, profit: true, speed: true, capital: true, price: true });
  assert.equal(reason("sales"), "Sales grew 30.0% a year from FY24 to FY26. The bar here is 15%.");
  assert.match(reason("price"), /P\/E of 24\.0 on expected earnings, over profit growth of 30\.0%, gives 0\.80/);
  assert.equal(growthSummary(growthChecks(input())), "Meets 5 of 5.");
});

test("slow, slowing, poor returns and a high price each fail", () => {
  const fiscal = [year(25, 100, 10, 0.1), year(26, 110, 11, 0.1)];
  assert.deepEqual(pass({ fiscal, quarterSales: 0.02, forwardPe: null }), { sales: false, profit: false, speed: false, capital: false, price: false });
  assert.match(reason("price", { fiscal, forwardPe: null }), /on past earnings/);
});

test("a loss on the way gives no growth rate; a loss in the latest year fails", () => {
  const before = { fiscal: [year(23, 100, 8.8), year(24, 110, -12.7), year(25, 120, -14), year(26, 300, 268)] };
  assert.deepEqual([pass(before).profit, pass(before).price], [null, null]);
  assert.equal(reason("profit", before), "It made a loss in FY24 and FY25, so a yearly growth rate would mislead.");
  const now = { fiscal: [year(25, 100, 10), year(26, 110, -5)] };
  assert.deepEqual([pass(now).profit, pass(now).price], [false, false]);
});

test("growth above 50% is shown as it is, and says it is counted as 50%", () => {
  const fast = { fiscal: [year(25, 100, 10), year(26, 200, 20)] };
  assert.match(reason("price", fast), /profit growth of 100\.0%, counted as 50%, gives 0\.48/);
  assert.match(reason("profit", fast), /Profit grew 100\.0% a year/);
});

test("shrinking sales do not count as speeding up because they shrink more slowly", () => {
  const fiscal = [year(25, 100, 10), year(26, 80, 8)];
  assert.equal(pass({ fiscal, quarterSales: -0.05 }).speed, false);
  assert.match(reason("speed", { fiscal, quarterSales: -0.05 }), /fell 5\.0% on a year earlier, against a fall of 20\.0% a year from FY25 to FY26/);
});

test("the figure shown and the outcome agree at the bar", () => {
  const fiscal = [year(25, 100, 10, 0.2), year(26, 114.98, 12.48, 0.1496)];
  assert.equal(reason("sales", { fiscal }), "Sales grew 15.0% a year from FY25 to FY26. The bar here is 15%.");
  assert.deepEqual([pass({ fiscal }).sales, pass({ fiscal }).profit, pass({ fiscal }).capital], [true, false, true]);
  assert.match(reason("profit", { fiscal }), /24\.8%/);
  assert.equal(pass({ forwardPe: 30.1 }).price, true); // shown as 1.00
});

test("a quarter with almost nothing to compare with is left out", () => {
  assert.equal(pass({ quarterSales: 2118 }).speed, null);
  assert.match(reason("speed", { quarterSales: 2118 }), /too small to compare/);
  assert.doesNotMatch(reason("speed", { quarterProfit: 31 }), /Profit/);
});

test("missing figures are not failures, and a financial company is judged on equity", () => {
  const none = { fiscal: [], quarterSales: null, quarterProfit: null, pe: null, forwardPe: null };
  assert.deepEqual(Object.values(pass(none)), [null, null, null, null, null]);
  assert.equal(growthSummary(growthChecks(input(none))), "None of these could be checked.");
  assert.match(reason("capital", { financial: true }), /Return on equity was 18\.0%/);
  assert.equal(growthSummary(growthChecks(input({ quarterSales: null }))), "Meets 4 of 4 that could be checked, out of 5.");
});
