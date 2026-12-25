import assert from "node:assert/strict";
import { test } from "node:test";
import { compileScreen, type ScreenPlan } from "@/lib/screener/evaluator";
import { buildFunnel } from "./funnel";

const plan = (query: string): ScreenPlan => {
  const compiled = compileScreen(query);
  assert.ok(compiled.ok);
  return compiled.plan;
};
const company = (symbol: string, roe: number | undefined, sector = "Energy", industry: string | undefined = "Oil") => ({
  symbol, name: symbol, sector, industry, ...(roe === undefined ? {} : { roe }),
});
const rows = [company("A", 0.1), company("B", 0.2), company("C", 0.3), company("D", 0.4), company("E", 0.5), company("F", 0.6, "Technology", "Software"), company("G", undefined)];
const names = (query: string) => buildFunnel(rows, plan(query)).matches.map((m) => m.company.symbol);

test("matches are ranked against companies the screen left out", () => {
  const top = buildFunnel(rows, plan("ROE > 45")).matches.find((m) => m.company.symbol === "E");
  assert.equal(top?.score, 100);
});

test("best ranked first, and a company missing the screened figure is left out", () => {
  assert.deepEqual(names("ROE > 25").filter((s) => s !== "F"), ["E", "D", "C"]);
});

test("the sector condition filters", () => {
  assert.deepEqual(names("Sector = 'Technology' AND ROE > 25"), ["F"]);
});

test("industry totals count every company, not only matches", () => {
  const funnel = buildFunnel(rows, plan("ROE > 45"));
  assert.deepEqual(funnel.industryCounts, { Oil: 6, Software: 1 });
  assert.equal(funnel.universeSize, 7);
});
