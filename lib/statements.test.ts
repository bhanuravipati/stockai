import assert from "node:assert/strict";
import test from "node:test";
import { inRupees, rupeeRate, splitPeriods, type RateDeps } from "./statements";

const deps = (over: Partial<Record<keyof RateDeps, unknown>> = {}): RateDeps => ({
  getFinancialRatios: async () => ({ financialCurrency: "USD", peRatio: 15 }),
  getFxRateToInr: async (currency: string) => (currency === "INR" ? 1 : 90),
  getCompanyInfo: async () => ({ marketCap: 450_000e7 }),
  getIncomeStatement: async () => [{ date: "2026-03-31", periodType: "annual", netIncome: 331e7 }],
  ...over,
}) as unknown as RateDeps;

test("statements in dollars get the rate, and rupee statements stay as they are", async () => {
  assert.deepEqual(await rupeeRate(deps(), "A", "NSE"), { currency: "USD", rate: 90 });
  assert.deepEqual(await rupeeRate(deps({ getFinancialRatios: async () => ({ financialCurrency: "INR", peRatio: 15 }) }), "A", "NSE"), { currency: "INR", rate: 1 });
});

test("statements in rupees that Yahoo labels as dollars are not multiplied", async () => {
  const income = [{ date: "2026-03-31", periodType: "annual" as const, netIncome: 30_000e7 }];
  assert.deepEqual(await rupeeRate(deps(), "A", "NSE", income), { currency: "INR", rate: 1 });
});

test("an unknown currency or a missing rate is told, never taken for rupees", async () => {
  assert.deepEqual(await rupeeRate(deps({ getFinancialRatios: async () => ({}) }), "A", "NSE"), { currency: null, rate: null });
  assert.deepEqual(await rupeeRate(deps({ getFxRateToInr: async () => null }), "A", "NSE"), { currency: "USD", rate: null });
});

test("only money is turned into rupees: not the date, a tax rate or a number of shares", () => {
  const [row] = inRupees([{ date: "2026-03-31", periodType: "annual", revenue: 100, dilutedEps: 0.8, taxRateForCalcs: 0.25, basicAverageShares: 4, netIncome: undefined }], 90);
  assert.deepEqual(row, { date: "2026-03-31", periodType: "annual", revenue: 9000, dilutedEps: 72, taxRateForCalcs: 0.25, basicAverageShares: 4, netIncome: undefined });
});

test("years and quarters are kept apart, a period with no figures is left out", () => {
  const rows = [
    { date: "2022-03-31", periodType: "annual" as const, revenue: undefined },
    { date: "2026-03-31", periodType: "annual" as const, revenue: 400 },
    { date: "2026-03-31", periodType: "quarterly" as const, revenue: 110 },
    { date: "2026-06-30", periodType: "quarterly" as const, revenue: 0 },
  ];
  const { annual, quarterly } = splitPeriods(rows, ["revenue"]);
  assert.deepEqual([annual.map((r) => r.revenue), quarterly.map((r) => r.revenue)], [[400], [110, 0]]);
});
