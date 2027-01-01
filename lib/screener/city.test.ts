import assert from "node:assert/strict";
import test from "node:test";
import type { YearFigures } from "../company-history";
import { getPeerColumn } from "../peer-columns";
import { ask, change, CITY_KEYS, figuresAt, glassOf, hasCrane, lookAt, lookOf, moves, QUESTIONS, rise, stopsOf, weatherOf } from "./city";
import type { Explored } from "./explore";
import { compileScreen } from "./index";

const make = (symbol: string, more: object = {}) => ({ symbol, name: symbol, sector: "Industrials", industry: "Steel", ...more }) as unknown as Explored;

test("a building shows the business: light for profit, cracks for debt", () => {
  assert.deepEqual([lookOf(-5, 0.2, false).lit, lookOf(25, 0, false).lit, lookOf(60, 0, false).lit, lookOf(null, 0, false).lit], [0, 1, 1, null]);
  assert.deepEqual([lookOf(5, 1, false).crack, lookOf(5, 2, false).crack, lookOf(5, 9, false).crack, lookOf(5, 9, true).crack], [0, 0.5, 1, 0]);
  assert.deepEqual([hasCrane(make("A", { capitalWorkToNetBlock: 0.3 })), hasCrane(make("A", { capitalWorkToNetBlock: 0.05 })), hasCrane(make("A"))], [true, false, false]);
});

test("the glass is taller than a building cheaper than its peers", () => {
  assert.deepEqual([glassOf(make("A", { peRatio: 10, industryPe: 20 })), glassOf(make("A", { peRatio: 40, industryPe: 20 })), glassOf(make("A", { peRatio: -4, industryPe: 20 })), glassOf(make("A", { peRatio: 10 }))], [2, 0.5, null, null]);
  assert.ok(rise(200, 1000) > 1.2 * rise(100, 1000) && rise(-5, 1000) === 0);
  assert.deepEqual([0.2, 0, -0.2].map((v) => weatherOf(make("A", { aboveAvg200: v }))), [1, 0, -1]);
});

test("every question is a screen that runs, and its figures are asked for", () => {
  for (const q of QUESTIONS) {
    const c = compileScreen(q.query);
    assert.ok(c.ok, q.id);
    for (const key of [...c.plan.metricKeys, ...q.by.map((b) => b.key)]) assert.ok(getPeerColumn(key) && CITY_KEYS.includes(key), `${q.id}: ${key}`);
  }
});

test("an answer holds everyone who fits, the best first with the reason", () => {
  const strained = QUESTIONS.find((q) => q.id === "strained")!;
  const rows = [make("FINE", { debtToEquity: 20, interestCover: 9, netMargin: 0.2 }), make("BAD", { debtToEquity: 200, interestCover: 1.5, netMargin: 0.02 }), make("WORSE", { debtToEquity: 400, interestCover: 0.5, netMargin: -0.1 })];
  const { all, stops } = ask(strained, rows);
  assert.deepEqual([[...all].sort(), stops.map((s) => s.company.symbol)], [["BAD", "WORSE"], ["WORSE", "BAD"]]);
  assert.match(stops[0].why, /Interest Coverage 0\.50.*Debt \/ Equity 4\.00/);
});

const history: Record<string, YearFigures[]> = { A: [[25, 100, 10, 50, 100, 500], [26, 400, -4, 300, 100, 900]], B: [[25, 200, 20, 0, 100, 700], [26, 300, 30, 0, 100, 800]], C: [[26, 50, 5, 0, 10, null]] };
const rows = [make("A", { revenue: 5e9 }), make("B", { revenue: 3e9 }), make("C")];

test("the years are those most companies reported, then now", () => {
  assert.deepEqual(stopsOf(rows, history).map((s) => s.label), ["FY25", "FY26", "Now"]);
  assert.equal(figuresAt(rows[2], history, { year: 25, label: "" }), null);
  assert.equal(figuresAt(rows[0], history, { year: null, label: "" })![1], 500);
  assert.deepEqual(lookAt(rows[0], history.A[1]), { lit: 0, crack: 1 });
  assert.deepEqual([change(300, 200), change(5, -1), change(null, 5)], [50, null, null]);
});

test("climbers are ranked by the places they gained, among those with both years", () => {
  const { up, down, among } = moves(rows, history, "sales", { year: 25, label: "" }, { year: 26, label: "" });
  assert.deepEqual([up.map((m) => [m.company.symbol, m.from, m.to]), down.map((m) => m.company.symbol), among], [[["A", 2, 1]], ["B"], 2]);
});
