import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeStock, type AnalyzeDeps } from "./analyze";
import type { NumbersInput } from "./numbers";
import type { SavedProfile } from "./profile";
import { BY_CODE, PACKS, QUESTIONS, QUESTIONS_VERSION } from "./questions";
import type { CompanyProfile, Report, ResearchInput, ResearchResult } from "./types";

type Company = Awaited<ReturnType<AnalyzeDeps["findCompany"]>>;

const profile: CompanyProfile = {
  symbol: "TCS",
  name: "TCS",
  exchange: "NSE",
  sector: "Technology",
  industry: "Software",
  marketCap: 1e13,
  size: "large",
  businessSummary: { text: "IT company", sourceIds: ["p1"] },
  revenueSources: [],
  isLender: false,
  isInsurer: false,
  governmentOwned: null,
  exportHeavy: null,
  cyclical: null,
  recentlyListed: null,
  sources: [{ id: "p1", url: "https://p.com", title: "p" }],
};

const researchResult = (over: Partial<ResearchResult> = {}): ResearchResult => ({
  answers: [{ questionId: "policy_support", score: 2, reason: "r", sourceIds: ["s1"] }],
  redFlags: [],
  changeTriggers: ["a rate cut"],
  sources: [{ id: "s1", url: "https://a.com", title: "a" }],
  model: "claude-haiku-5-5",
  usage: { inputTokens: 1, outputTokens: 1, searches: 1 },
  profile,
  questionPlan: { packs: [], added: [], notApplicable: [], rejected: [] },
  questions: QUESTIONS,
  removedByReview: 0,
  trimmedByReview: [],
  ...over,
});

function fakeDeps(
  overrides: {
    company?: Company;
    numbers?: NumbersInput | null;
    research?: AnalyzeDeps["research"];
    saved?: SavedProfile | null;
  } = {}
) {
  const saved: Report[] = [];
  const profiles: SavedProfile[] = [];
  const company = "company" in overrides ? overrides.company! : { id: "c1", symbol: "TCS", name: "TCS", exchange: "NSE" };
  const numbers =
    "numbers" in overrides ? overrides.numbers! : { price: 120, sector: "Technology", industry: "Software", peerPeRatios: [] };
  const deps: AnalyzeDeps = {
    findCompany: async () => company,
    fetchNumbers: async () => numbers,
    research: overrides.research,
    save: async (_companyId, report) => {
      saved.push(report);
    },
    loadProfile: async () => overrides.saved ?? null,
    saveProfile: async (_companyId, p) => {
      profiles.push(p);
    },
  };
  return { deps, saved, profiles };
}

const stored = (over: Partial<SavedProfile> = {}): SavedProfile => ({
  profile,
  plan: { packs: [], added: [], notApplicable: [], rejected: [] },
  version: 3,
  questionsVersion: QUESTIONS_VERSION,
  sector: "Technology",
  industry: "Software",
  builtAt: new Date().toISOString(),
  ...over,
});

test("numbers-only report is saved with the price", async () => {
  const { deps, saved, profiles } = fakeDeps({
    numbers: { price: 120, twoHundredDayAverage: 100, peerPeRatios: [], revenueGrowth: 0.25 },
  });
  const r = await analyzeStock("tcs", deps);
  assert.equal(r.symbol, "TCS");
  assert.equal(r.researchIncluded, false);
  assert.equal(r.priceAtVerdict, 120);
  assert.deepEqual(r.questions?.map((q) => q.id), QUESTIONS.filter((q) => BY_CODE.has(q.id)).map((q) => q.id));
  assert.ok(r.pillars.some((p) => p.id === "valuation"), "the figures-only report has the valuation lenses");
  assert.equal(saved.length, 1);
  assert.equal(profiles.length, 0);
});

test("research answers and sources are merged with the numbers", async () => {
  const { deps } = fakeDeps({ research: async () => researchResult() });
  const r = await analyzeStock("TCS", deps);
  assert.equal(r.researchIncluded, true);
  assert.equal(r.answers.length, 35);
  assert.equal(r.answers.find((a) => a.questionId === "policy_support")?.score, 2);
  assert.deepEqual(r.sources.map((s) => s.id).sort(), ["p1", "s1", "yahoo"]);
  assert.deepEqual(r.changeTriggers, ["a rate cut"]);
});

test("the report keeps the figures, profile and question list", async () => {
  const { deps, profiles } = fakeDeps({ research: async () => researchResult({ removedByReview: 2 }) });
  const r = await analyzeStock("TCS", deps);
  assert.equal(r.numbers?.price, 120);
  assert.equal(r.profile?.size, "large");
  assert.equal(r.removedByReview, 2);
  assert.equal(r.listVersion, 1);
  assert.equal(profiles[0].version, 1);
  assert.equal(profiles[0].industry, "Software");
});

test("switched-off questions do not count against coverage", async () => {
  const lender = [...QUESTIONS.filter((q) => !PACKS.lender.switchesOff.includes(q.id)), ...PACKS.lender.adds];
  const { deps } = fakeDeps({ research: async () => researchResult({ questions: lender }) });
  const r = await analyzeStock("TCS", deps);
  assert.equal(r.answers.length, 36);
  assert.equal(r.answers.some((a) => a.questionId === "debt_level"), false);
});

test("a recent profile is sent to the agent and not rebuilt", async () => {
  let sent: ResearchInput | undefined;
  const { deps, profiles } = fakeDeps({
    saved: stored(),
    research: async (input) => {
      sent = input;
      return researchResult();
    },
  });
  const r = await analyzeStock("TCS", deps);
  assert.equal(sent?.saved?.profile.size, "large");
  assert.equal(r.listVersion, 3);
  assert.equal(profiles.length, 0);
});

test("refresh rebuilds the profile as the next version", async () => {
  let sent: ResearchInput | undefined;
  const { deps, profiles } = fakeDeps({
    saved: stored(),
    research: async (input) => {
      sent = input;
      return researchResult();
    },
  });
  await analyzeStock("TCS", deps, { refresh: true });
  assert.equal(sent?.saved, null);
  assert.equal(profiles[0].version, 4);
});

test("progress runs from numbers to verdict", async () => {
  const { deps } = fakeDeps({
    research: async (_input, onProgress) => {
      onProgress?.("company", "done");
      return researchResult();
    },
  });
  const seen: string[] = [];
  await analyzeStock("TCS", deps, { onProgress: (step, state) => seen.push(`${step}:${state}`) });
  assert.deepEqual(seen, ["numbers:working", "numbers:done", "company:working", "company:done", "verdict:done"]);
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

test("research failure saves neither report nor profile", async () => {
  const { deps, saved, profiles } = fakeDeps({
    research: async () => {
      throw new Error("search failed");
    },
  });
  await assert.rejects(analyzeStock("TCS", deps), /search failed/);
  assert.equal(saved.length + profiles.length, 0);
});

test("trimmed reasons are kept on the report and lower the confidence", async () => {
  const many = QUESTIONS.filter((q) => !BY_CODE.has(q.id)).map((q) => ({
    questionId: q.id, score: 1 as const, reason: "r", sourceIds: ["s1"],
  }));
  const all = many.map((a) => a.questionId);
  // Enough figures that confidence is not already low before any trimming.
  const numbers = {
    price: 120, sector: "Technology", peRatio: 14, peerPeRatios: [20, 20], revenueGrowth: 0.2, earningsGrowth: 0.2,
    operatingCashflow: 10, freeCashflow: 8, debtToEquity: 10, twoHundredDayAverage: 100, recommendationMean: 2, analystCount: 5,
    marketCap: 1000, priceToBook: 2, roe: 0.2, targetMeanPrice: 140, pastPERatios: [15, 16, 17],
  };
  const run = (trimmedByReview: string[]) =>
    analyzeStock("TCS", fakeDeps({ numbers, research: async () => researchResult({ answers: many, trimmedByReview }) }).deps);
  const plain = await run([]);
  const trimmed = await run(all);
  assert.deepEqual(trimmed.trimmedByReview, all);
  assert.notEqual(plain.confidence, trimmed.confidence);
});
