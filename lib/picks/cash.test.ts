import assert from "node:assert/strict";
import { test } from "node:test";
import { cashYears } from "./cash";

const fiscal = [{ year: "FY25", profit: 53_214_400_000 }, { year: "FY26", profit: 60_620_000_000 }];

test("yearly cash and profit are paired by financial year, in crore, oldest first", () => {
  const rows = [
    { date: "2026-03-31", periodType: "annual" as const, operatingCashFlow: 15_413_700_000 },
    { date: "2025-12-31", periodType: "quarterly" as const, operatingCashFlow: 1 },
    { date: "2025-03-31", periodType: "annual" as const, operatingCashFlow: 5_642_700_000 },
  ];
  assert.deepEqual(cashYears(rows, fiscal, 1), [
    { year: "FY25", cash: 564.27, profit: 5321.44 },
    { year: "FY26", cash: 1541.37, profit: 6062 },
  ]);
});

test("foreign money is turned into rupees, and without a rate there is nothing to compare", () => {
  const rows = [{ date: "2026-03-31", periodType: "annual" as const, operatingCashFlow: 100_000_000 }];
  assert.equal(cashYears(rows, fiscal, 85)[0].cash, 850); // the profit is in rupees already
  assert.deepEqual(cashYears(rows, fiscal, null), []);
});

test("a year without cash or without profit is left out", () => {
  const rows = [{ date: "2022-03-31", periodType: "annual" as const, operatingCashFlow: 5 }, { date: "2026-03-31", periodType: "annual" as const }];
  assert.deepEqual(cashYears(rows, fiscal, 1), []);
});
