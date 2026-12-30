import assert from "node:assert/strict";
import { test } from "node:test";
import { quarterlyGrowth } from "./yfinance";

const quarter = (date: string, more: object) => ({ date, periodType: "quarterly" as const, ...more });

test("sales growth reads operatingRevenue, the only top line Yahoo sends for Indian companies", () => {
  const growth = quarterlyGrowth([
    quarter("2026-09-30", { operatingRevenue: 110, costOfRevenue: 60, netIncome: 15 }),
    quarter("2026-03-31", { operatingRevenue: 500, costOfRevenue: 60, netIncome: 90 }),
    quarter("2026-06-30", { operatingRevenue: 100, costOfRevenue: 60, netIncome: 20 }),
  ]);
  assert.deepEqual([growth.salesVarQoQ?.toFixed(2), growth.profitVarQoQ?.toFixed(2)], ["0.10", "-0.25"]);
});

test("a lender gets no sales growth, and one quarter gives nothing", () => {
  const bank = quarterlyGrowth([quarter("2026-06-30", { operatingRevenue: 100, netInterestIncome: 90, netIncome: 20 }), quarter("2026-09-30", { operatingRevenue: 110, netInterestIncome: 95, netIncome: 22 })]);
  assert.equal(bank.salesVarQoQ, null);
  assert.equal(bank.profitVarQoQ?.toFixed(2), "0.10");
  assert.deepEqual(quarterlyGrowth([quarter("2026-09-30", { netIncome: 5 })]), { salesVarQoQ: null, profitVarQoQ: null });
});
