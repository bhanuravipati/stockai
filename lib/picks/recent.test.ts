import assert from "node:assert/strict";
import { test } from "node:test";
import { recentRun } from "./recent";
import type { RunCompany } from "./run-view";
import { GROUPS } from "./score";
import type { WinnerCard } from "./winners";

const company = (symbol: string, over: Partial<RunCompany> = {}): RunCompany => ({
  symbol, name: `${symbol} Limited`, industry: "Auto Parts", state: "done", step: null, done: [], error: null, reused: false, judgement: null, ...over,
});
const card = (symbol: string, score: number): WinnerCard => ({
  symbol, name: `${symbol} Limited`, industry: "Auto Parts", reused: false,
  groups: GROUPS.map(({ id }) => ({ id, score, items: [] })),
  risk: { marketCap: 1e12, beta: 1, betaIndex: "nifty", debtToEquity: 10, financial: false },
  redFlags: [], objections: [],
  research: { answers: [], documents: [{ kind: "annual_report", status: "used" }], byCode: [] },
  headline: null, caseAgainst: null, removedByReview: 0, pricedAt: "2026-12-25T00:00:00Z", researchedAt: "2026-12-25T00:00:00Z",
});
const AT = "2026-12-25T04:00:00.000Z";

test("companies are listed best first, and the ones with no report last", () => {
  const run = recentRun({ id: "r", status: "stopped", companies: [company("FAILED", { state: "failed" }), company("LOW"), company("HIGH")] }, AT, [card("LOW", 20), card("HIGH", 90)]);
  assert.deepEqual(run.companies.map((c) => c.symbol), ["HIGH", "LOW", "FAILED"]);
  assert.equal(run.companies[0].result?.total, 90);
  assert.equal(run.companies[2].result, null);
  assert.equal(run.startedAt, AT);
});

test("the score comes from the report, not from what the run noted when it finished", () => {
  const old = company("A", { judgement: { total: 12, verdict: "skip" } as RunCompany["judgement"] });
  assert.equal(recentRun({ id: "r", status: "done", companies: [old] }, AT, [card("A", 90)]).companies[0].result?.total, 90);
});

test("each industry is named once, and a company without one adds none", () => {
  const companies = [company("A"), company("B"), company("C", { industry: "Steel" }), company("D", { industry: null })];
  assert.deepEqual(recentRun({ id: "r", status: "running", companies }, AT, []).industries, ["Auto Parts", "Steel"]);
});

test("each company carries its valuation, and an older report says it cannot tell", () => {
  const views = [{ id: "industry" as const, price: 130, basis: "" }, { id: "past" as const, price: 134, basis: "" }];
  const priced = { ...card("A", 90), valuation: { price: 100, pricedAt: AT, views, leaders: [], checks: [], assumes: null, analystTarget: null, cashRange: null } };
  const { companies } = recentRun({ id: "r", status: "done", companies: [company("A"), company("B")] }, AT, [priced, card("B", 50)]);
  assert.deepEqual(companies.map((c) => [c.result?.valuation, c.result?.gap]), [["underpriced", 0.32], ["unknown", null]]);
});
