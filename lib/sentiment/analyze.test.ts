import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeStock, type AnalyzeDeps } from "./analyze";
import type { NumbersInput } from "./numbers";
import type { Report } from "./types";

type Company = Awaited<ReturnType<AnalyzeDeps["findCompany"]>>;

function fakeDeps(overrides: {
  company?: Company;
  numbers?: NumbersInput | null;
  research?: AnalyzeDeps["research"];
} = {}) {
  const saved: Report[] = [];
  const company = "company" in overrides ? overrides.company! : { id: "c1", symbol: "TCS", name: "TCS", exchange: "NSE" };
  const numbers = "numbers" in overrides ? overrides.numbers! : { price: 120, peerPeRatios: [] };
  const deps: AnalyzeDeps = {
    findCompany: async () => company,
    fetchNumbers: async () => numbers,
    research: overrides.research,
    save: async (_companyId, report) => {
      saved.push(report);
    },
  };
  return { deps, saved };
}

test("numbers-only report is saved with the price", async () => {
  const { deps, saved } = fakeDeps({
    numbers: { price: 120, twoHundredDayAverage: 100, peerPeRatios: [], revenueGrowth: 0.25 },
  });
  const r = await analyzeStock("tcs", deps);
  assert.equal(r.symbol, "TCS");
  assert.equal(r.researchIncluded, false);
  assert.equal(r.priceAtVerdict, 120);
  assert.equal(saved.length, 1);
});

test("research answers and sources are merged with the numbers", async () => {
  const { deps } = fakeDeps({
    research: async () => ({
      answers: [{ questionId: "policy_support", score: 2, reason: "r", sourceIds: ["s1"] }],
      redFlags: [],
      changeTriggers: ["a rate cut"],
      sources: [{ id: "s1", url: "https://a.com", title: "a" }],
      model: "claude-opus-5-5",
      usage: { inputTokens: 1, outputTokens: 1, searches: 1 },
    }),
  });
  const r = await analyzeStock("TCS", deps);
  assert.equal(r.researchIncluded, true);
  assert.equal(r.answers.length, 26);
  assert.equal(r.answers.find((a) => a.questionId === "policy_support")?.score, 2);
  assert.deepEqual(r.sources.map((s) => s.id).sort(), ["s1", "yahoo"]);
  assert.deepEqual(r.changeTriggers, ["a rate cut"]);
});

test("unknown symbol fails and saves nothing", async () => {
  const { deps, saved } = fakeDeps({ company: null });
  await assert.rejects(analyzeStock("ZZZ", deps), /ZZZ is not in the company list/);
  assert.equal(saved.length, 0);
});

test("no Yahoo data fails and saves nothing", async () => {
  const { deps, saved } = fakeDeps({ numbers: null });
  await assert.rejects(analyzeStock("TCS", deps), /No market data for TCS/);
  assert.equal(saved.length, 0);
});

test("research failure saves nothing", async () => {
  const { deps, saved } = fakeDeps({
    research: async () => {
      throw new Error("search failed");
    },
  });
  await assert.rejects(analyzeStock("TCS", deps), /search failed/);
  assert.equal(saved.length, 0);
});
