import assert from "node:assert/strict";
import { test } from "node:test";
import { halvesInWords, summarise, type CompanyRow } from "./view";

const row = (symbol: string, sector: string | null, check?: Partial<NonNullable<CompanyRow["check"]>>): CompanyRow => ({
  symbol, name: null, sector,
  check: check ? { createdAt: "", recent: true, health: 50, sentiment: "neutral", confidence: "low", nowScore: null, recordScore: null, headline: null, redFlags: 0, segments: [], againstNifty: [], ...check } : null,
});

test("the summary averages only companies with a score and names what needs attention", () => {
  const s = summarise([
    row("A", "Tech", { health: 80, sentiment: "very_bullish" }), row("B", "Tech", { health: 41, sentiment: "bearish" }),
    row("C", "Banks", { health: null, sentiment: "not_enough_data" }), row("D", null),
  ]);
  assert.equal(s.average, 61);
  assert.equal(s.checked, 3);
  assert.deepEqual(s.attention.map((r) => r.symbol), ["B"]);
  assert.deepEqual(s.concentration, { sector: "Tech", count: 2 });
  assert.equal(summarise([row("A", "Tech")]).concentration, null);
  assert.equal(summarise([]).average, null);
});

test("the gap between now and the record is put in words", () => {
  assert.match(halvesInWords({ nowScore: 70, recordScore: 40 }), /better now/);
  assert.match(halvesInWords({ nowScore: 40, recordScore: 70 }), /past figures look better/);
  assert.match(halvesInWords({ nowScore: null, recordScore: 70 }), /not enough/);
});
