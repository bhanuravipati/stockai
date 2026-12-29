import assert from "node:assert/strict";
import { test } from "node:test";
import { applyGaps, splitGaps } from "./price-splits";

const bar = (date: string, close: number, volume = 100) => ({ date, open: close, high: close, low: close, close, volume });
const split = (date: string, numerator: number, denominator = 1) => ({ date, numerator, denominator });

test("a split Yahoo recorded but did not apply is found, with a bonus it forgot (Capri Global)", () => {
  const bars = [bar("2023-12-28", 760), bar("2023-12-29", 769.65), bar("2024-01-01", 193.73), bar("2024-03-05", 230)];
  assert.deepEqual(splitGaps(bars, [split("2024-03-05", 2)]), [{ date: "2024-01-01", factor: 4 }]);
});

test("other real cases: Motilal Oswal 4:1 and Trent 3:2", () => {
  assert.deepEqual(splitGaps([bar("2023-12-29", 393.9), bar("2024-01-01", 100)], [split("2024-06-10", 4)]), [{ date: "2024-01-01", factor: 4 }]);
  assert.deepEqual(splitGaps([bar("2025-12-31", 149.4), bar("2026-01-01", 100)], [split("2026-06-04", 3, 2)]), [{ date: "2026-01-01", factor: 1.5 }]);
});

test("a consolidation of shares works the other way round", () => {
  assert.deepEqual(splitGaps([bar("2024-01-31", 10), bar("2024-02-01", 99)], [split("2024-02-01", 1, 10)]), [{ date: "2024-02-01", factor: 0.1 }]);
});

test("a demerger, a crash, a split already applied and a split of another year are left alone", () => {
  const demerger = [bar("2026-04-29", 284.9), bar("2026-04-30", 100)];
  assert.deepEqual(splitGaps(demerger, []), []);
  assert.deepEqual(splitGaps(demerger, [split("2026-06-04", 2)]), [], "not the split's size");
  assert.deepEqual(splitGaps(demerger, [split("2027-02-01", 3)]), [], "another year");
  assert.deepEqual(splitGaps([bar("2024-08-01", 400), bar("2024-08-02", 100)], [split("2024-03-05", 4)]), [], "after the split");
  assert.deepEqual(splitGaps([bar("2024-03-04", 100), bar("2024-03-05", 101)], [split("2024-03-05", 2)]), []);
});

test("prices before the gap are divided and volumes multiplied", () => {
  const got = applyGaps([bar("2023-12-29", 800), bar("2024-01-01", 200)], [{ date: "2024-01-01", factor: 4 }]);
  assert.deepEqual(got, [bar("2023-12-29", 200, 400), bar("2024-01-01", 200)]);
});

test("a monthly bar with the gap inside it keeps its later close", () => {
  const month = { date: "2024-02-01", open: 960, high: 1000, low: 240, close: 248, volume: 100 };
  const [, got] = applyGaps([bar("2024-01-01", 900), month, bar("2024-03-01", 260)], [{ date: "2024-02-15", factor: 4 }]);
  assert.deepEqual([got.open, got.high, got.low, got.close], [240, 250, 240, 248]);
});

test("bars with only a date and a close work, and no gap changes nothing", () => {
  assert.deepEqual(applyGaps([{ date: "2023-12-29", close: 800 }, { date: "2024-01-01", close: 200 }], [{ date: "2024-01-01", factor: 4 }])[0], { date: "2023-12-29", close: 200 });
  const same = [bar("2024-01-01", 5)];
  assert.equal(applyGaps(same, []), same);
});
