import assert from "node:assert/strict";
import test from "node:test";
import { financialYear, yearlyHistory } from "./company-history";

const bar = (date: string, close: number) => ({ date, close });

test("a year end belongs to the Indian financial year most of it lies in", () => {
  assert.deepEqual(["2026-03-31", "2025-12-31", "2026-06-30", "2025-09-30"].map((d) => financialYear(new Date(d))), [26, 26, 26, 25]);
});

test("money is in crores of rupees, and the market value is that year end's", () => {
  const rows = [{ date: "2025-03-31", totalRevenue: 2e9, netIncome: -1e8, totalDebt: 0, stockholdersEquity: 1e9, ordinarySharesNumber: 1e7 }];
  assert.deepEqual(yearlyHistory(rows, [bar("2025-03-01", 500)], { rate: 2, shares: 1e7 }), [[25, 400, -20, 0, 200, 500]]);
  assert.deepEqual(yearlyHistory(rows, [], { rate: null, shares: 1e7 }), []);
});

test("a bonus or split raises the older share counts, new shares that were paid for do not", () => {
  const row = (year: number, shares: number, equity: number) => ({ date: `${year}-03-31`, totalRevenue: 1e9, stockholdersEquity: equity, ordinarySharesNumber: shares });
  const bars = [2024, 2025, 2026].map((y) => bar(`${y}-03-01`, 100));
  const values = (rows: ReturnType<typeof row>[], shares: number) => yearlyHistory(rows, bars, { rate: 1, shares }).map((y) => y[5]);
  assert.deepEqual(values([row(2024, 1e7, 1e9), row(2025, 1e7, 1e9), row(2026, 2e7, 1.1e9)], 2e7).map((v) => Math.round(v!)), [182, 182, 200]);
  assert.deepEqual(values([row(2024, 1e7, 1e9), row(2025, 2e7, 2e9), row(2026, 2e7, 2e9)], 2e7), [100, 200, 200]);
  assert.deepEqual(values([row(2025, 1e7, 1e9), row(2026, 1e7, 1e9)], 1e8), [1000, 1000]);
});

test("two reports in one financial year: the later one counts", () => {
  const rows = [{ date: "2025-09-30", totalRevenue: 1e9 }, { date: "2025-12-31", totalRevenue: 2e9 }, { date: "2026-03-31", totalRevenue: 3e9 }];
  assert.deepEqual(yearlyHistory(rows, [], { rate: 1, shares: null }).map((y) => [y[0], y[1]]), [[25, 100], [26, 300]]);
});
