import assert from "node:assert/strict";
import test from "node:test";
import { yearlyMetrics, type YearRow } from "./company-metrics";
import { flowOf, flowsOf } from "./money-flow";

const Cr = 1e7;
/** Karur Vysya Bank, Adani Green and others as Yahoo gave them, in round numbers. */
const bank: YearRow = { date: "2026-03-31", interestIncome: 1000 * Cr, nonInterestIncome: 200 * Cr, netInterestIncome: 400 * Cr, interestExpense: 600 * Cr, operatingRevenue: 600 * Cr, provisionandWriteOffofAssets: 60 * Cr, pretaxIncome: 280 * Cr, taxProvision: 70 * Cr, netIncome: 210 * Cr, reconciledDepreciation: 12 * Cr, totalAssets: 12000 * Cr, stockholdersEquity: 1200 * Cr, totalDeposits: 9000 * Cr, netLoan: 7500 * Cr };
const plant: YearRow = { date: "2026-03-31", operatingRevenue: 1000 * Cr, EBIT: 640 * Cr, operatingIncome: 640 * Cr, interestExpense: 480 * Cr, reconciledDepreciation: 270 * Cr, pretaxIncome: 160 * Cr, taxProvision: 0, netIncome: 160 * Cr };
const sum = (f: ReturnType<typeof flowOf>) => Math.round(f!.running + f!.wear + f!.interest + f!.tax + f!.kept + (f!.badLoans ?? 0));

test("a bank's ₹100 is interest and fees, and savers are paid first", () => {
  const f = flowOf(bank, { lender: true, rate: 1 })!;
  assert.deepEqual([f.year, f.earned, f.interest, f.badLoans, f.tax, f.kept, f.bank], [26, 1200, 50, 5, 5.8, 17.5, true]);
  assert.equal(sum(f), 100);
});

test("a plant's ₹100 is its sales, and Yahoo's words for them may differ", () => {
  const f = flowOf(plant, { lender: false, rate: null })!;
  assert.deepEqual([f.earned, f.running, f.wear, f.interest, f.kept, f.badLoans, f.bank], [null, 9, 27, 48, 16, null, false]);
});

test("a loss, a tax refund, a one-off gain and a partner's profit still add up to 100", () => {
  for (const change of [{ pretaxIncome: -100 * Cr, netIncome: -100 * Cr, EBIT: 380 * Cr, operatingIncome: 380 * Cr }, { taxProvision: -50 * Cr, netIncome: 210 * Cr }, { EBIT: 2000 * Cr, pretaxIncome: 1520 * Cr, netIncome: 1520 * Cr }, { netIncome: 300 * Cr }])
    assert.equal(sum(flowOf({ ...plant, ...change }, { lender: false, rate: 1 })), 100);
  assert.ok(flowOf({ ...plant, EBIT: 2000 * Cr, pretaxIncome: 1520 * Cr, netIncome: 1520 * Cr }, { lender: false, rate: 1 })!.other > 50);
});

test("what does not fit together is left out", () => {
  assert.equal(flowOf({ date: "2026-03-31", operatingRevenue: 10, netIncome: 5 }, { lender: false, rate: 1 }), null);
  assert.equal(flowOf({ ...plant, pretaxIncome: 900 * Cr, netIncome: 900 * Cr }, { lender: false, rate: 1 }), null);
  assert.equal(flowOf({ ...plant, pretaxIncome: -5000 * Cr, netIncome: -5000 * Cr }, { lender: false, rate: 1 }), null);
});

test("years come oldest first, one for each financial year", () => {
  const years = flowsOf([plant, { ...plant, date: "2025-03-31" }, { ...plant, date: "2024-12-31" }], { lender: false, rate: 1 });
  assert.deepEqual(years.map((f) => f.year), [25, 26]);
});

test("a bank's own figures, and no cost to income for one that owns an insurer", () => {
  const before = { ...bank, date: "2025-03-31", netLoan: 6000 * Cr, totalDeposits: 7500 * Cr, totalAssets: 10000 * Cr };
  const of = (y: YearRow) => yearlyMetrics([before, y], { lender: true, rate: 1, now: Date.parse("2026-12-30") });
  const m = of(bank);
  const near = (v: number | undefined, to: number) => assert.ok(Math.abs(v! - to) < 0.0005, `${v} is ${to}`);
  near(m.interestMargin, 400 / 11000); near(m.loanGrowth1y, 0.25); near(m.depositGrowth1y, 0.2); near(m.loansToDeposits, 7500 / 9000); near(m.provisionsToLoans, 60 / 6750);
  near(m.costToIncome, (600 - 280 - 60) / 600); near(m.costOfFunds, 600 / 9800);
  assert.equal(of({ ...bank, totalPremiumsEarned: 100 * Cr }).costToIncome, undefined);
  assert.equal(yearlyMetrics([{ ...bank, date: "2025-03-31" }, bank], { lender: false, rate: 1, now: Date.parse("2026-12-30") }).interestMargin, undefined);
});
