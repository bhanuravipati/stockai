import assert from "node:assert/strict";
import test from "node:test";
import type { Explored } from "./explore";
import { outsideOf, ownBusiness } from "./own-profit";
import { flagsOf, towers, VALUE_KEYS } from "./value";
import { OWN_KEYS } from "./own-profit";

const make = (more: object = {}) => ({ symbol: "A", name: "A", sector: "Industrials", industry: "Steel", netIncome: 1, peRatio: 10, otherIncomeShare: 0.5, ...more }) as unknown as Explored;
const near = (a: number | undefined, b: number) => assert.ok(Math.abs(a! - b) < 1e-9, `${a} is not ${b}`);

test("usual other income, an unknown one, and a finance company are left as they are", () => {
  for (const c of [make({ otherIncomeShare: 0.3 }), make({ otherIncomeShare: undefined }), make({ otherIncomeShare: -2 }), make({ sector: "Financial Services", industry: "Capital Markets", otherIncomeShare: 2 })]) assert.equal(ownBusiness(c), c);
  assert.deepEqual(flagsOf(make({ sector: "Financial Services", industry: "Capital Markets", otherIncomeShare: 2 })), []);
});

test("half the profit from outside doubles what the price is for the rest", () => {
  const own = ownBusiness(make({ peVsIndustry: -0.5, peAverage3y: 10, roe: 0.3, roe3y: 0.3, lowestRoe4y: 0.2 }));
  near(own.peRatio, 20);
  near(own.peVsIndustry, 0);
  near(own.peAverage3y, 12); // one of the three years was half as good
  near(own.roe, 0.15);
  near(own.roe3y, 0.25);
  near(own.lowestRoe4y, 0.15);
});

test("growth that came from the gain is no growth", () => {
  const some = ownBusiness(make({ epsGrowth3y: 0.6, pegReal: 10 / 60, growthForPrice: 6.2 })); // 60% growth and 2% dividend
  const g = 1.6 * Math.cbrt(0.5) - 1;
  near(some.epsGrowth3y, g);
  near(some.pegReal, 20 / (100 * g));
  near(some.growthForPrice, (100 * g + 2) / 20);
  const none = ownBusiness(make({ epsGrowth3y: 0.2, pegReal: 0.5, growthForPrice: 2 }));
  assert.ok(none.epsGrowth3y! < 0 && none.growthForPrice === undefined && none.pegReal === undefined);
});

test("profit before interest keeps more, as interest is paid from it", () => {
  // EBIT 100, interest 60, so 40 before tax, half of it from outside: 80 of the 100 is its own.
  const own = ownBusiness(make({ ebit: 100, interestExpense: 60, evToEbit: 8, roce: 0.2, interestCover: 100 / 60 }));
  near(own.evToEbit, 10);
  near(own.roce, 0.16);
  near(own.interestCover, 80 / 60);
});

test("in the towers a one-off gain is not cheap, and says why", () => {
  const gain = make({ symbol: "GAIN", peRatio: 3, otherIncomeShare: 1.7 });
  const plain = make({ symbol: "PLAIN", peRatio: 25, otherIncomeShare: 0 });
  const list = towers([gain, plain], [{ key: "peRatio", weight: 3, wants: { under: 15 } }]);
  assert.deepEqual(list.map((t) => t.company.symbol), ["PLAIN", "GAIN"]);
  assert.deepEqual([list[1].total, list[1].parts[0].value], [0, null]);
  assert.match(list[1].flags[0], /^All its profit/);
  assert.equal(list[1].company, gain);
  assert.ok(outsideOf(gain) > 1);
  for (const key of OWN_KEYS) assert.ok(VALUE_KEYS.includes(key), key);
});
