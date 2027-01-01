import assert from "node:assert/strict";
import test from "node:test";
import type { YearFigures } from "../company-history";
import { workedOut } from "../company-metrics";
import { getPeerColumn } from "../peer-columns";
import { BOOK_KEYS, bookRows, booksOf } from "./book";
import type { Explored } from "./explore";

const make = (symbol: string, marketCap: number, bookValueGrowth3y?: number) => ({ symbol, name: symbol, sector: "S", industry: "I", marketCap, bookValueGrowth3y }) as unknown as Explored;
const year = (y: number, book?: number | null): YearFigures => [y, 1, 1, 1, 1, 1, book];

test("the fastest growing first, companies without a book value left out, and no nearly empty year", () => {
  for (const key of BOOK_KEYS) assert.ok(getPeerColumn(key));
  const history = { SLOW: [year(25, 10), year(26, 11)], FAST: [year(25, 10), year(26, 20)], NEW: [year(26, 5)], OLD: [[25, 1, 1, 1, 1, 1], [26, 1, 1, 1, 1, 1]] as YearFigures[], ODD: [year(20, 1), year(25, 1), year(26, 1)], C: [year(25, 1), year(26, 2)], D: [year(25, 1), year(26, 2)] };
  const { rows, years, middle, known } = bookRows([make("SLOW", 5, 0.1), make("FAST", 1, 1), make("NEW", 9), make("OLD", 9), make("ODD", 3), make("C", 2, 0.5), make("D", 2, 0.4)], history);
  assert.deepEqual([rows.map((r) => r.company.symbol), years, middle, known], [["FAST", "C", "D", "SLOW", "ODD"], [25, 26], 0.5, 5]);
  assert.deepEqual(booksOf(undefined), []);
});

test("the growth of book value comes from the saved years, and the years themselves are not sent along", () => {
  const now = new Date();
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 3, 1)).getUTCFullYear() % 100 - 1;
  const m = workedOut({ symbol: "A", name: "A", history: [year(last - 3, 100), year(last - 2, 110), year(last - 1, 121), year(last, 133.1)] });
  assert.ok(Math.abs(m.bookValueGrowth3y! - 0.1) < 1e-9 && Math.abs(m.bookValueGrowth1y! - 0.1) < 1e-9);
  assert.deepEqual([m.risingBookYears, "history" in m], [3, false]);
});
