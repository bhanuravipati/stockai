import assert from "node:assert/strict";
import test from "node:test";
import { getPeerColumn } from "../peer-columns";
import type { Explored } from "./explore";
import { OWN, rowOf, rowsOf, span } from "./pictures";

const make = (symbol: string, more: object) => ({ symbol, name: symbol, sector: "S", industry: "Steel", ...more }) as unknown as Explored;

test("every picture asks for figures that exist", () => {
  for (const { keys } of Object.values(OWN)) for (const key of keys) assert.ok(getPeerColumn(key), key);
});
test("the cash loop is stock and customers less suppliers, the shortest first", () => {
  const rows = [make("SLOW", { inventoryDays: 100, debtorDays: 60, payableDays: 40 }), make("FAST", { inventoryDays: 20, debtorDays: 5, payableDays: 60 }), make("PART", { inventoryDays: 20 })];
  const { rows: found, middle, known } = rowsOf("loop", rows, {});
  assert.deepEqual([found.map((r) => [r.company.symbol, r.text]), middle, known], [[["FAST", "-35 days"], ["SLOW", "120 days"]], 120, 2]);
  assert.deepEqual(span("loop", found), [-60, 160]);
  const many = [10, 10, 10, 10, 9000].map((inventoryDays, i) => make(`C${i}`, { inventoryDays, debtorDays: 0, payableDays: 0 }));
  assert.deepEqual(span("loop", rowsOf("loop", many, {}).rows), [0, 25], "one odd company does not flatten the rest");
});
test("interest takes all when the profit does not cover it", () => {
  const eaten = (interestCover?: number) => rowOf("interest", make("A", { interestCover }), {})?.marks[0];
  assert.deepEqual([eaten(4), eaten(0.5), eaten(-3), eaten()], [25, 100, 100, undefined]);
});
test("sales and profit are shared among the employees, in lakh", () => {
  assert.deepEqual(rowOf("people", make("A", { revenue: 5e9, netIncome: 1e9, employees: 1000 }), {})!.marks, [50, 10]);
  assert.equal(rowOf("people", make("A", { revenue: 5e9, employees: 0 }), {}), null);
});
test("good and bad years need three years, and hold today too", () => {
  const history = { A: [[23, 100, 10, 0, 1, 1], [24, 100, -5, 0, 1, 1], [25, 100, 8, 0, 1, 1]], B: [[25, 100, 8, 0, 1, 1]] } as never;
  assert.deepEqual(rowOf("cycle", make("A", { revenue: 100, netIncome: 12 }), history)!.marks, [-5, 12, 12, 10, -5, 8]);
  assert.equal(rowOf("cycle", make("B", { revenue: 100, netIncome: 12 }), history), null);
});
