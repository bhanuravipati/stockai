import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreNumbers, type NumbersInput } from "./numbers";

const good: NumbersInput = {
  sector: "Technology", price: 120, twoHundredDayAverage: 100,
  peRatio: 14, peerPeRatios: [20, 20, 20], revenueGrowth: 0.25, earningsGrowth: 0.12,
  operatingCashflow: 100, freeCashflow: 70, debtToEquity: 10, recommendationMean: 1.5, analystCount: 10,
};
const scores = (i: NumbersInput) =>
  Object.fromEntries(scoreNumbers(i, "TCS.NS").answers.map((a) => [a.questionId, a.score]));

test("scores each measure", () => {
  assert.deepEqual(scores(good), {
    valuation: 2, revenue_growth: 2, profit_growth: 1, cash_conversion: 2,
    debt_level: 2, price_trend: 2, analyst_view: 2,
  });
});

test("financial companies skip debt and cash flow", () => {
  const s = scores({ ...good, sector: "Financial Services", debtToEquity: 900, operatingCashflow: -5 });
  assert.equal(s.debt_level, null);
  assert.equal(s.cash_conversion, null);
});

test("valuation needs a positive P/E and two peers", () => {
  assert.equal(scores({ ...good, peRatio: -3 }).valuation, null);
  assert.equal(scores({ ...good, peRatio: undefined }).valuation, null);
  assert.equal(scores({ ...good, peerPeRatios: [20] }).valuation, null);
});

test("cash burn and thin analyst coverage", () => {
  assert.equal(scores({ ...good, operatingCashflow: -1 }).cash_conversion, -2);
  assert.equal(scores({ ...good, freeCashflow: -1 }).cash_conversion, -1);
  assert.equal(scores({ ...good, analystCount: 2 }).analyst_view, null);
});

test("no data gives seven unanswered questions", () => {
  const { answers } = scoreNumbers({ peerPeRatios: [] }, "X.NS");
  assert.equal(answers.length, 7);
  assert.ok(answers.every((a) => a.score === null));
});
