import assert from "node:assert/strict";
import { test } from "node:test";
import { industryMedians } from "./industry";

const row = (symbol: string, peRatio: number | null, over = {}) => ({ symbol, industry: "Widgets", sector: "Tech", peRatio, priceToBook: peRatio && peRatio / 10, ...over });
const five = [10, 20, 30, 40, 50].map((pe, i) => row(`P${i}`, pe));

test("the middle of the industry, without the company itself or companies making a loss", () => {
  const rows = [...five, row("ME", 1000), row("LOSS", -5), row("NONE", null)];
  assert.deepEqual(industryMedians(rows, { symbol: "ME", industry: "Widgets", sector: "Tech" }), { pe: 30, pb: 3 });
});

test("a small industry falls back to its sector, and nothing is guessed when that is small too", () => {
  const rows = [...five.slice(0, 2), ...[60, 70, 80].map((pe, i) => row(`S${i}`, pe, { industry: "Gears" }))];
  assert.equal(industryMedians(rows, { symbol: "ME", industry: "Widgets", sector: "Tech" }).pe, 60);
  assert.deepEqual(industryMedians(rows.slice(0, 4), { symbol: "ME", industry: "Widgets", sector: "Tech" }), { pe: null, pb: null });
  assert.equal(industryMedians(five.map((r) => ({ ...r, industry: null, sector: null })), { symbol: "ME", industry: null, sector: null }).pe, null);
});
