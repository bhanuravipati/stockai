import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_INDUSTRIES, selectFinalists } from "./finalists";
import type { RankedRow } from "./types";

type Extra = { industry?: string; known?: number; netIncome?: number | null; marketCap?: number; financial?: boolean };

const row = (symbol: string, score: number | null, { industry = "A", known = 8, netIncome = 100, marketCap = 1000, financial = false }: Extra = {}): RankedRow => ({
  company: { symbol, name: symbol, industry, marketCap, ...(netIncome === null ? {} : { netIncome }) },
  score,
  parts: { quality: score, growth: score, value: score, safety: score },
  known,
  financial,
  usesSector: false,
});

const select = (rows: RankedRow[], industries = ["A"], dropped: string[] = []) => selectFinalists(rows, { industries, dropped });
const names = (rows: RankedRow[]) => rows.map((r) => r.company.symbol);
const reasons = (rows: RankedRow[], industries = ["A"]) =>
  Object.fromEntries(select(rows, industries).excluded.map((e) => [e.row.company.symbol, e.reason]));

test("the top three of an industry are kept, best first", () => {
  const result = select([row("C", 60), row("A", 90), row("D", 55), row("B", 70)]);
  assert.deepEqual(names(result.finalists), ["A", "B", "C"]);
  assert.deepEqual(result.excluded.map((e) => e.reason), ["not_top_three"]);
});

test("each company left out gets the first reason that applies", () => {
  assert.deepEqual(
    reasons([
      row("FEW", 90, { known: 4 }),
      row("NOPROFITFIGURE", 90, { netIncome: null }),
      row("NOSCORE", null),
      row("LOSS", 20, { netIncome: -1 }),
      row("WEAK", 49.9),
    ]),
    { FEW: "too_little_data", NOPROFITFIGURE: "too_little_data", NOSCORE: "too_little_data", LOSS: "made_a_loss", WEAK: "below_average" },
  );
});

test("a score of exactly 50 qualifies", () => {
  assert.deepEqual(names(select([row("A", 50)]).finalists), ["A"]);
});

test("a financial company needs only four figures", () => {
  assert.deepEqual(names(select([row("A", 70, { known: 4, financial: true })]).finalists), ["A"]);
});

test("equal scores are ordered by market value", () => {
  assert.deepEqual(names(select([row("SMALL", 60, { marketCap: 1 }), row("BIG", 60, { marketCap: 2 })]).finalists), ["BIG", "SMALL"]);
});

test("over the limit, every industry keeps its best", () => {
  const industries = ["A", "B", "C", "D"];
  // D is far weaker than the rest, so ranking by score alone would leave it out.
  const rows = industries.flatMap((industry, i) => [0, 1, 2].map((n) => row(`${industry}${n}`, (industry === "D" ? 55 : 90 - i) - n, { industry })));
  const result = select(rows, industries);
  assert.equal(result.finalists.length, 10);
  assert.ok(names(result.finalists).includes("D0"));
  assert.deepEqual(result.excluded.map((e) => e.reason), ["over_the_limit", "over_the_limit"]);
  assert.deepEqual(result.finalists.map((r) => r.score), [...result.finalists.map((r) => r.score)].sort((a, b) => b! - a!));
});

test("dropped companies and unchosen industries appear in neither list", () => {
  const result = select([row("A", 90), row("GONE", 80), row("OTHER", 80, { industry: "B" })], ["A"], ["GONE"]);
  assert.deepEqual(names(result.finalists), ["A"]);
  assert.deepEqual(result.excluded, []);
});

test("an industry with one weak company sends nobody", () => {
  assert.deepEqual(select([row("ONLY", 30)]).finalists, []);
});

test("too many industries is refused", () => {
  const industries = Array.from({ length: MAX_INDUSTRIES + 1 }, (_, i) => `I${i}`);
  assert.throws(() => select([], industries), RangeError);
});

test("the same industry named twice counts once toward the limit", () => {
  const repeated = Array.from({ length: MAX_INDUSTRIES + 1 }, () => "A");
  assert.deepEqual(names(select([row("ONE", 60)], repeated).finalists), ["ONE"]);
});
