import assert from "node:assert/strict";
import { test } from "node:test";
import { ratiosInRupees, statementsInRupees, type RupeeDeps } from "./statement-rupees";

const year = { date: "2026-03-31", periodType: "annual" as const };
const deps = (over: Partial<Record<keyof RupeeDeps, unknown>> = {}) =>
  ({
    getFinancialRatios: async () => ({ financialCurrency: "USD", peRatio: 15 }),
    getFxRateToInr: async () => 90,
    getMarketSeries: async () => ({ "USDINR=X": null }),
    getCompanyInfo: async () => ({ marketCap: 440_000e7 }),
    getIncomeStatement: async () => [{ ...year, netIncome: 331e7 }],
    ...over,
  }) as unknown as RupeeDeps;
const never = async () => assert.fail("must not be asked");

test("a dollar company's money becomes rupees; share counts, tax rates and gaps do not change", async () => {
  const rows = [{ ...year, netIncome: 331e7, dilutedEps: 0.8, dilutedAverageShares: 4e9, basicAverageShares: 4e9, taxRateForCalcs: 0.25, ebitda: undefined }];
  const out = await statementsInRupees(rows, "A", "NSE", "flow", deps({ getIncomeStatement: never }));
  assert.deepEqual(out, {
    statements: [{ ...year, netIncome: 331e7 * 90, dilutedEps: 72, dilutedAverageShares: 4e9, basicAverageShares: 4e9, taxRateForCalcs: 0.25, ebitda: undefined }],
    converted: { currency: "USD", rate: 90, ownRates: false },
  });
});

test("a balance sheet is checked against the company's yearly profit", async () => {
  const rows = [{ ...year, totalAssets: 100 }];
  assert.equal((await statementsInRupees(rows, "A", "NSE", "flow", deps())).statements[0].totalAssets, 9000);
  const alreadyRupees = deps({ getIncomeStatement: async () => [{ ...year, netIncome: 29_000e7 }] });
  assert.deepEqual(await statementsInRupees(rows, "A", "NSE", "flow", alreadyRupees), { statements: rows, converted: null });
});

test("a rupee company is returned as it is, with no further requests", async () => {
  const rows = [{ ...year, netIncome: 5 }];
  const rupee = deps({ getFinancialRatios: async () => ({ financialCurrency: "INR" }), getFxRateToInr: async () => 1, getCompanyInfo: never, getIncomeStatement: never });
  assert.deepEqual(await statementsInRupees(rows, "A", "NSE", "flow", rupee), { statements: rows, converted: null });
});

test("dollars are never passed off as rupees", async () => {
  const rows = [{ ...year, netIncome: 5 }];
  await assert.rejects(statementsInRupees(rows, "A", "NSE", "flow", deps({ getFinancialRatios: async () => ({}) })), /currency/);
  await assert.rejects(statementsInRupees(rows, "A", "NSE", "flow", deps({ getFxRateToInr: async () => null })), /USD/);
});

test("nothing is asked when there are no statements", async () => {
  assert.deepEqual(await statementsInRupees([], "A", "NSE", "flow", deps({ getFinancialRatios: never })), { statements: [], converted: null });
});

/** ₹70 a dollar until March 2025, ₹80 for the next nine months, ₹88 for January to March 2026. */
const daily = Array.from({ length: 800 }, (_, i) => new Date(Date.UTC(2024, 0, 22 + i)).toISOString().slice(0, 10))
  .map((date) => ({ date, close: date <= "2025-03-31" ? 70 : date <= "2025-12-31" ? 80 : 88 }));
const withHistory = deps({ getMarketSeries: async () => ({ "USDINR=X": daily }) });
const near = (actual: number | undefined, expected: number) => assert.ok(actual !== undefined && Math.abs(actual - expected) < 0.05, `${actual} is not ${expected}`);

test("profit uses its own period's average rate", async () => {
  const rows = [{ date: "2025-03-31", periodType: "annual", netIncome: 331e7 }, { ...year, netIncome: 331e7 }, { ...year, periodType: "quarterly", netIncome: 331e7 }];
  const out = await statementsInRupees(rows, "A", "NSE", "flow", withHistory);
  const rates = out.statements.map((s) => s.netIncome / 331e7);
  near(rates[0], 70);
  near(rates[1], (275 * 80 + 90 * 88) / 365);
  near(rates[2], 88);
  assert.deepEqual(out.converted, { currency: "USD", rate: 90, ownRates: true });
});

test("a balance sheet uses the rate on its closing date", async () => {
  const rows = [{ date: "2025-03-31", periodType: "annual", totalAssets: 100 }, { ...year, totalAssets: 100 }];
  assert.deepEqual((await statementsInRupees(rows, "A", "NSE", "balance", withHistory)).statements.map((s) => s.totalAssets), [7000, 8800]);
});

test("cash in hand uses the rate on its own day, not the year's average", async () => {
  const [row] = (await statementsInRupees([{ ...year, beginningCashPosition: 100, endCashPosition: 100 }], "A", "NSE", "flow", withHistory)).statements;
  assert.deepEqual([row.beginningCashPosition, row.endCashPosition], [7000, 8800]);
});

test("a period older than the rate history falls back to today's rate, and that is said", async () => {
  const out = await statementsInRupees([{ date: "2020-03-31", periodType: "annual", totalAssets: 100 }, { ...year, totalAssets: 100 }], "A", "NSE", "balance", withHistory);
  assert.deepEqual(out.statements.map((s) => s.totalAssets), [9000, 8800]);
  assert.equal(out.converted?.ownRates, false);
});

test("the money figures among the ratios become rupees; the ratios do not change", async () => {
  const usd = { peRatio: 20, targetMeanPrice: 1200, freeCashflow: 1, operatingCashflow: 2, totalCash: 3, totalDebt: undefined, financialCurrency: "USD" };
  assert.deepEqual(await ratiosInRupees(usd, async () => 90), { ...usd, freeCashflow: 90, operatingCashflow: 180, totalCash: 270, financialCurrency: "INR" });
  assert.deepEqual(await ratiosInRupees({ freeCashflow: 1, financialCurrency: "INR" }, async () => 1), { freeCashflow: 1, financialCurrency: "INR" });
  assert.deepEqual(await ratiosInRupees({}, async () => 1), {});
});

test("with no exchange rate the money figures are left out", async () => {
  const out = await ratiosInRupees({ peRatio: 20, freeCashflow: 1, financialCurrency: "USD" }, async () => null);
  assert.deepEqual([out.peRatio, out.freeCashflow], [20, undefined]);
});
