import assert from "node:assert/strict";
import test from "node:test";
import type { Explored } from "./explore";
import { readOff, tiltOf, weigh, weightsOf } from "./scale";
import { VALUE_KEYS } from "./value";

const make = (more: object = {}) => ({ symbol: "A", name: "A", sector: "Industrials", industry: "Steel", netIncome: 1, peRatio: 10, industryPe: 20, peVsIndustry: -0.5, priceToBook: 2, industryPb: 2, pbVsIndustry: 0, worthGap: 0.5, epsGrowth3y: 0.08, growthForPrice: 0.6, peVsPast: 0.25, ...more }) as unknown as Explored;
const worths = (c: Explored) => weightsOf(c).map((w) => (w.worth === null ? null : Math.round(w.worth)));

test("each measure says what ₹100 gets", () => assert.deepEqual(worths(make()), [200, 100, 150, 60, 80]));

test("the pan holds the average, and the heavier side goes down", () => {
  const w = weigh(weightsOf(make()))!;
  assert.equal(Math.round(w.gets), 118);
  assert.equal(w.side, "worth");
  assert.ok(tiltOf(w.gets) < 0 && tiltOf(50) > 0 && tiltOf(100) === 0);
  assert.deepEqual(w.apart?.map((x) => x.id), ["growth", "profit"]);
  assert.equal(weigh(weightsOf(make()), ["profit", "cash"])!.side, "price");
});

test("a loss weighs nothing, and an unknown figure is left out and not counted as nothing", () => {
  assert.deepEqual(worths(make({ netIncome: -1, peRatio: -5, peVsIndustry: undefined, peVsPast: undefined, growthForPrice: undefined })), [0, 100, 150, 0, 0]);
  const some = weightsOf(make({ peVsPast: undefined, growthForPrice: undefined }));
  assert.deepEqual([some[3].worth, some[4].worth], [null, null]);
  assert.equal(weigh(some)!.on.length, 3);
  assert.equal(weigh(some, ["profit", "assets"]), null);
});

test("profit from outside the business is not weighed, and owing more than it owns is worth nothing", () => {
  assert.deepEqual(worths(make({ otherIncomeShare: 0.5 })), [100, 100, 150, 30, 40]);
  assert.deepEqual(worths(make({ otherIncomeShare: 1.7, priceToBook: undefined, pbVsIndustry: undefined, netWorth: -5 })), [0, 0, 150, 0, 0]);
  assert.deepEqual(worths(make({ otherIncomeShare: 0.2 }))[0], 200);
});

test("one odd figure counts only so far", () => {
  const w = weightsOf(make({ worthGap: 40 }))[2];
  assert.deepEqual([w.worth, w.counted], [4100, 250]);
});

test("the link is read safely, and every figure used is asked for", () => {
  assert.deepEqual(readOff("cash,nonsense,past"), ["cash", "past"]);
  assert.deepEqual(readOff(null), []);
  for (const key of ["peVsIndustry", "industryPe", "pbVsIndustry", "industryPb", "worthGap", "growthForPrice", "peVsPast", "priceToBook", "netWorth", "otherIncomeShare", "netIncome", "epsGrowth3y"]) assert.ok(VALUE_KEYS.includes(key), key);
});
