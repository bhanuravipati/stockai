import assert from "node:assert/strict";
import test from "node:test";
import { bookGrowth, financialYear, keepYears, yearlyHistory, type YearFigures } from "./company-history";

const bar = (date: string, close: number) => ({ date, close });

test("a year end belongs to the Indian financial year most of it lies in", () => {
  assert.deepEqual(["2026-03-31", "2025-12-31", "2026-06-30", "2025-09-30"].map((d) => financialYear(new Date(d))), [26, 26, 26, 25]);
});

test("money is in crores of rupees, and the market value is that year end's", () => {
  const rows = [{ date: "2025-03-31", totalRevenue: 2e9, netIncome: -1e8, totalDebt: 0, stockholdersEquity: 1e9, ordinarySharesNumber: 1e7 }];
  assert.deepEqual(yearlyHistory(rows, [bar("2025-03-01", 500)], { rate: 2, shares: 1e7 }), [[25, 400, -20, 0, 200, 500, 200]]);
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

const at = (year: number, shares: number, equity: number) => ({ date: `${year}-03-31`, totalRevenue: 1e9, stockholdersEquity: equity, ordinarySharesNumber: shares });
const books = (rows: ReturnType<typeof at>[], shares: number, splits: { date: string; times: number }[] = []) => yearlyHistory(rows, [], { rate: 1, shares, splits }).map((y) => y[6]);

test("book value is for each of today's shares, whether or not Yahoo restated the old counts", () => {
  const bonus = [{ date: "2025-08-26", times: 2 }];
  assert.deepEqual(books([at(2025, 1e7, 1e9), at(2026, 2e7, 1.2e9)], 2e7, bonus), [50, 60], "old count not restated");
  assert.deepEqual(books([at(2025, 2e7, 1e9), at(2026, 2e7, 1.2e9)], 2e7, bonus), [50, 60], "already restated");
  assert.deepEqual(books([at(2025, 1e7, 1e9), at(2026, 1e7, 1.2e9)], 1.25e7, [{ date: "2026-08-01", times: 1.25 }]), [80, 96], "a small bonus after the last year end");
  assert.deepEqual(books([at(2026, 1e7, 1e10)], 2e8, [{ date: "2026-12-23", times: 5 }]), [50], "a bonus Yahoo left out of the split");
  assert.deepEqual(books([at(2025, 1e7, 1e9), at(2026, 1e6, 1.2e9)], 1e6, [{ date: "2025-08-01", times: 0.1 }]), [1000, 1200], "ten shares made into one");
});

test("a shell with next to nothing has no book value", () => assert.deepEqual(books([at(2026, 1e9, -1e5)], 1e9), [null]));

test("shares sold for money are not a split, and a jump nobody explains leaves the older years out", () => {
  assert.deepEqual(books([at(2025, 1e7, 1e9), at(2026, 1.5e7, 3e9)], 1.5e7), [100, 200]);
  assert.deepEqual(books([at(2024, 1e7, 1e9), at(2025, 1e7, 1e9), at(2026, 3e7, 1.1e9)], 3e7).map((b) => b && Math.round(b)), [null, null, 37]);
});

const year = (y: number, book: number | null): YearFigures => [y, 1, 1, 1, 1, 1, book];
test("book growth needs its years, and the count stops at the first that did not rise", () => {
  const now = Date.parse("2026-12-30");
  const of = (...b: (number | null)[]) => bookGrowth(b.map((v, i) => year(27 - b.length + i, v)), now);
  assert.deepEqual(of(100, 110, 121, 133.1).risingBookYears, 3);
  assert.ok(Math.abs(of(100, 110, 121, 133.1).bookValueGrowth3y! - 0.1) < 1e-9);
  assert.deepEqual([of(100, 120, 110, 130).risingBookYears, of(100, 110, 120, 110).risingBookYears], [1, 0]);
  assert.deepEqual(of(110, 121), { bookValueGrowth1y: 121 / 110 - 1, bookValueGrowth3y: null, risingBookYears: null });
  assert.deepEqual([of(-5, 1, 2, 3).bookValueGrowth3y, of(-5, 1, 2, 3).risingBookYears, of(1, 2, 3, -4).bookValueGrowth1y], [null, 3, null]);
  assert.equal(bookGrowth([year(22, 1), year(23, 2)], now).bookValueGrowth1y, null, "stopped reporting");
  assert.equal(bookGrowth(undefined, now).risingBookYears, null);
});

test("years Yahoo no longer sends are kept, in today's shares", () => {
  assert.deepEqual(keepYears([year(23, 100), year(24, 120)], [year(24, 60), year(25, 70)]).map((y) => [y[0], y[6]]), [[23, 50], [24, 60], [25, 70]]);
  assert.deepEqual(keepYears([year(23, 100), year(24, 120)], [year(24, 121), year(25, 130)]).map((y) => y[6]), [100, 121, 130], "a small correction is not a split");
  assert.deepEqual(keepYears([year(20, 100)], [year(24, 60)]).map((y) => y[6]), [null, 60], "no year in common");
  assert.deepEqual([keepYears([year(24, 1)], []).length, keepYears(null, [year(24, 1)]).length], [1, 1]);
  assert.equal(keepYears(Array.from({ length: 10 }, (_, i) => year(14 + i, 1)), [year(23, 1), year(24, 1)]).length, 10);
});
