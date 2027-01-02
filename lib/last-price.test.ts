import assert from "node:assert/strict";
import { test } from "node:test";
import { completeBars, withLastPrice } from "./yfinance";

const bar = (day: string, close: number | null) => ({ date: new Date(`${day}T03:45:00Z`), open: 100, high: 105, low: 99, close, volume: 5 });

test("the newest blank close is filled only by a price of the same day", () => {
  const bars = [bar("2026-12-31", 101), bar("2027-01-01", null)];
  const at = (time: string) => ({ regularMarketPrice: 106, regularMarketTime: new Date(time) });
  const filled = completeBars(withLastPrice(bars, at("2027-01-01T10:09:30Z")));
  assert.deepEqual(filled.at(-1), { date: "2027-01-01", open: 100, high: 106, low: 99, close: 106, volume: 5 });
  assert.equal(completeBars(withLastPrice(bars, at("2026-12-31T10:09:30Z"))).length, 1);
  assert.equal(completeBars(withLastPrice(bars)).length, 1);
  assert.deepEqual(withLastPrice([bar("2027-01-01", 101)], at("2027-01-01T10:09:30Z"))[0].close, 101);
});
