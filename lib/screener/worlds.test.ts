import assert from "node:assert/strict";
import test from "node:test";
import type { YearFigures } from "../company-history";
import { getPeerColumn } from "../peer-columns";
import type { Explored } from "./explore";
import { canStack, CHECKS, checksFor, climb, grownText, marksOf, pageOf, ranked, result, runnersOf, stacks, trackEnd, WORLD_KEYS } from "./worlds";

const make = (symbol: string, more: object = {}) => ({ symbol, name: symbol, sector: "Industrials", industry: "Steel", ...more }) as unknown as Explored;
const check = (id: string) => CHECKS.find((c) => c.id === id)!;

test("a company climbs one step for each check, and a missing figure is no step", () => {
  const good = make("GOOD", { netMargin: 0.1, salesGrowth3y: 0.2, debtToEquity: 20, roe: 0.2, peVsIndustry: -0.1 });
  const mixed = make("MIXED", { netMargin: 0.1, salesGrowth3y: 0.02, debtToEquity: 20 });
  assert.deepEqual(climb([good, mixed], CHECKS).map((c) => c.steps), [[0, 1, 2, 3, 4, 5], [0, 1, 1, 2, 2, 2]]);
  assert.deepEqual(result(mixed, check("returns")), { pass: null, text: "ROE not known" });
});

test("lenders are never judged by debt or by margins on sales", () => {
  const bank = make("BANK", { sector: "Financial Services", debtToEquity: 900, roa: 0.016 });
  assert.equal(result(bank, check("debt")).pass, true);
  assert.deepEqual([canStack(bank, "kept"), canStack(bank, "price")], [false, true]);
});

test("a stack holds a coin for each rupee, cheapest first and losses last", () => {
  const list = stacks([make("LOSS", { peRatio: -4, netIncome: -5 }), make("DEAR", { peRatio: 240 }), make("CHEAP", { peRatio: 8.4, industryPe: 20 })], "price");
  assert.deepEqual(list.map((s) => [s.company.symbol, s.coins, s.note]), [["CHEAP", 8, "₹8.4"], ["DEAR", 100, "₹240"], ["LOSS", 0, "Loss"]]);
  const kept = stacks([make("A", { netMargin: 0.12 }), make("B", { netMargin: -0.05 }), make("C")], "kept");
  assert.deepEqual(kept.map((s) => [s.coins, s.gold, s.note]), [[100, 12, "₹12"], [100, 0, "Loses ₹5.0"], [0, 0, "No figure"]]);
});

test("whoever is open joins the first page", () => {
  const all = [3, 2, 1].map((n) => make(`C${n}`, { marketCap: n }));
  assert.deepEqual([pageOf(all, 0, 2, null), pageOf(all, 0, 2, "C1"), pageOf(all, 1, 2, null)].map((p) => p.map((c) => c.symbol)), [["C3", "C2"], ["C3", "C1"], ["C1"]]);
});

test("the race measures growth since the start, and leaves out who cannot be measured", () => {
  const history: Record<string, YearFigures[]> = { A: [[24, 100, -5, 0, 0, 0], [25, null, 5, 0, 0, 0]], B: [[24, 200, 10, 0, 0, 0], [25, 100, 10, 0, 0, 0]] };
  const rows = [make("A", { revenue: 3e9, netIncome: 1e8 }), make("B", { revenue: 1e9, netIncome: 1e8 }), make("C", { revenue: 1e9 })];
  const stops = [{ year: 24, label: "FY24" }, { year: 25, label: "FY25" }, { year: null, label: "Now" }];
  const run = runnersOf(rows, history, stops, "sales");
  assert.deepEqual(run.map((r) => [r.company.symbol, r.at]), [["A", [1, 1, 3]], ["B", [1, 0.5, 0.5]]]);
  assert.deepEqual(runnersOf(rows, history, stops, "profit").map((r) => r.company.symbol), ["B"]);
  assert.equal(ranked(run, 2)[0].company.symbol, "A");
  assert.deepEqual([grownText(1.84), grownText(0.5), grownText(4)], ["+84%", "−50%", "4.0 times"]);
});

test("one far winner does not squeeze the rest", () => {
  const run = [40, 2, 1.8, 1.5].map((x, i) => ({ company: make(`R${i}`), at: [1, x], amounts: [1, x] }));
  assert.ok(trackEnd(run) < 3);
  assert.deepEqual(marksOf(2.2), [1, 1.25, 1.5, 1.75, 2]);
});

test("every figure the worlds read exists", () => { for (const k of WORLD_KEYS) assert.ok(getPeerColumn(k), k); });

test("one trade is asked its own questions, against its own usual figure", () => {
  const banks = [1, 2, 3, 4, 5].map((n) => make(`B${n}`, { industry: "Banks - Regional", interestMargin: n / 100, provisionsToLoans: n / 1000, roa: n / 100, depositGrowth1y: n / 10, priceToBook: n }));
  const own = checksFor(banks);
  assert.deepEqual(own.map((c) => c.key), ["interestMargin", "provisionsToLoans", "roa", "depositGrowth1y", "pbVsIndustry"]);
  assert.deepEqual([own[0].over, own[1].under], [3, 0.3]);
  assert.deepEqual([result(banks[4], own[0]).pass, result(banks[4], own[1]).pass, result(banks[0], own[1]).pass], [true, false, true]);
  assert.equal(checksFor([...banks, make("STEEL")]), CHECKS);
  assert.equal(checksFor(banks.slice(0, 2)), CHECKS);
});
