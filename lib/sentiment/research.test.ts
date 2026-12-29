import { test } from "node:test";
import assert from "node:assert/strict";
import type { Spawn } from "@/lib/agents/run-agent";
import { runPythonResearch } from "./research";
import { QUESTIONS } from "./questions";
import { scoreReport } from "./score";

const input = { companyName: "Tata Consultancy Services", symbol: "TCS", exchange: "NSE", today: "2026-12-13" };

const output = {
  answers: [{ questionId: "policy_support", score: 2, reason: "r", sourceIds: ["s1"] }],
  redFlags: [],
  changeTriggers: ["budget"],
  sources: [{ id: "s1", url: "https://a.com", title: "A" }],
  model: "some:model",
  usage: { inputTokens: 1, outputTokens: 2, searches: 3 },
  trace: { plan: ["research"] },
  profile: {
    symbol: "TCS",
    name: "Tata Consultancy Services",
    exchange: "NSE",
    sector: null,
    industry: null,
    marketCap: null,
    size: null,
    businessSummary: { text: "IT", sourceIds: ["p1"] },
    revenueSources: [],
    isLender: null,
    isInsurer: null,
    governmentOwned: null,
    exportHeavy: null,
    cyclical: null,
    recentlyListed: null,
    sources: [{ id: "p1", url: "https://p.com", title: "P" }],
  },
  questionPlan: { packs: [], added: [], notApplicable: [], rejected: [] },
  questions: [{ id: "policy_support", pillar: "macro", text: "q" }],
  removedByReview: 0,
  trimmedByReview: ["policy_support"],
};

const spawns =
  (code: number, stdout: string, stderr = ""): Spawn =>
  async () => ({ code, stdout, stderr });

test("edge pillar includes future_products", () => {
  assert.equal(QUESTIONS.find((q) => q.id === "future_products")?.pillar, "edge");
});

test("valid agent output is returned and the input goes in on stdin", async () => {
  let sent = "";
  const result = await runPythonResearch(input, {
    run: async (stdin) => {
      sent = stdin;
      return { code: 0, stdout: JSON.stringify(output), stderr: "" };
    },
  });
  assert.deepEqual(result, output);
  assert.deepEqual(JSON.parse(sent), input);
});

test("non-zero exit throws with the agent's message", async () => {
  await assert.rejects(
    runPythonResearch(input, { run: spawns(1, "", "Research failed: SENTIMENT_MODEL is not set.\n") }),
    /SENTIMENT_MODEL is not set/
  );
});

test("malformed or mis-shaped output throws", async () => {
  await assert.rejects(runPythonResearch(input, { run: spawns(0, "not json") }), /unreadable/i);
  await assert.rejects(
    runPythonResearch(input, { run: spawns(0, JSON.stringify({ ...output, answers: [{ questionId: "x", score: 9 }] })) }),
    /unreadable/i
  );
});

test("an answer citing an unknown source is discarded by the scorer", async () => {
  const bad = { ...output, answers: [{ ...output.answers[0], sourceIds: ["s42"] }] };
  const result = await runPythonResearch(input, { run: spawns(0, JSON.stringify(bad)) });
  const scored = scoreReport({ ...result, questions: QUESTIONS });
  assert.equal(scored.answers.find((a) => a.questionId === "policy_support")?.score, null);
});

test("progress lines reach the callback and not the error text", async () => {
  const lines = ['PROGRESS {"step": "company", "state": "working"}', "Research failed: boom"];
  const run: Spawn = async (_stdin, onLine) => {
    lines.forEach((line) => onLine?.(line));
    return { code: 1, stdout: "", stderr: lines.join("\n") };
  };
  const seen: string[] = [];
  await assert.rejects(
    runPythonResearch(input, { run, onProgress: (step, state) => seen.push(`${step}:${state}`) }),
    (error: Error) => error.message === "Research failed: boom"
  );
  assert.deepEqual(seen, ["company:working"]);
});

test("a result from an older agent without trimmed questions still parses", async () => {
  const { trimmedByReview, ...older } = output;
  assert.deepEqual(trimmedByReview, ["policy_support"]);
  const out = await runPythonResearch(input, { run: spawns(0, JSON.stringify(older)) });
  assert.deepEqual(out.trimmedByReview, []);
});

test("the agent's question list may hold every area, valuation included", async () => {
  const all = { ...output, questions: QUESTIONS.map(({ id, pillar, text }) => ({ id, pillar, text })) };
  const result = await runPythonResearch(input, { run: spawns(0, JSON.stringify(all)) });
  assert.ok(result.questions.some((q) => q.pillar === "valuation"));
});
