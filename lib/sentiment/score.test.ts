import { test } from "node:test";
import assert from "node:assert/strict";
import { BY_CODE, QUESTIONS, PILLARS } from "./questions";
import { scoreReport } from "./score";
import type { Answer, AnswerScore, PillarId } from "./types";

const sources = [{ id: "s1", url: "https://example.com", title: "x" }];
const answers = (pillar: PillarId, scores: AnswerScore[]): Answer[] =>
  QUESTIONS.filter((q) => q.pillar === pillar)
    .slice(0, scores.length)
    .map((q, i) => ({ questionId: q.id, score: scores[i], reason: q.id, sourceIds: ["s1"] }));
const worked = [
  ...answers("macro", [2, 1, 1, 1, 1]),
  ...answers("edge", [2, 2, 1, 1, 1]),
  ...answers("execution", [1, 1, 1, 1, 0]),
  ...answers("reality", [-1, -1, -1, 0, 0]),
  ...answers("valuation", [0, 0, 1, 1, -1]),
];
const run = (a: Answer[], redFlags: Parameters<typeof scoreReport>[0]["redFlags"] = []) =>
  scoreReport({ questions: QUESTIONS, answers: a, redFlags, sources });

test("35 questions, weights total 100", () => {
  assert.equal(QUESTIONS.length, 35);
  assert.equal(PILLARS.reduce((s, p) => s + p.weight, 0), 100);
});

test("worked example is Bullish +34, Medium confidence", () => {
  const r = run(worked);
  assert.deepEqual(r.pillars.map((p) => p.score), [60, 70, 40, -30, 10]);
  assert.equal(r.score, 34);
  assert.equal(r.verdict, "BULLISH");
  assert.equal(r.confidence, "MEDIUM");
  assert.equal(r.topFor.length, 3);
  assert.equal(r.topAgainst.length, 3);
});

test("answers citing unknown sources are dropped", () => {
  const r = run(worked.map((a) => ({ ...a, sourceIds: ["made-up"] })));
  assert.equal(r.coverage, 0);
  assert.equal(r.verdict, "NOT_ENOUGH_DATA");
  assert.equal(r.score, null);
  assert.deepEqual(r.topFor, []);
});

test("sourced red flag caps at Neutral; unsourced one is ignored", () => {
  const flag = { type: "auditor" as const, detail: "resigned", sourceIds: ["s1"] };
  const capped = run(worked, [flag]);
  assert.equal(capped.verdict, "NEUTRAL");
  assert.equal(capped.cappedByRedFlag, true);
  assert.equal(capped.score, 34);
  assert.equal(run(worked, [{ ...flag, sourceIds: ["nope"] }]).verdict, "BULLISH");
});

test("numbers-only is Low confidence", () => {
  const questions = QUESTIONS.filter((q) => BY_CODE.has(q.id));
  const all = [...answers("reality", [2, 2, 2, 2, 2, 2]), ...answers("valuation", [2, 2, 2, 2, 2, 2, 2])];
  const r = scoreReport({ questions, answers: all, redFlags: [], sources });
  assert.equal(r.verdict, "STRONG_BULLISH");
  assert.equal(r.confidence, "LOW");
});

test("confidence drops one level when more than a third of researched reasons were trimmed", () => {
  const researched = worked.filter((a) => !BY_CODE.has(a.questionId));
  const ids = researched.map((a) => a.questionId);
  const withTrims = (n: number) =>
    scoreReport({ questions: QUESTIONS, answers: worked, redFlags: [], sources, trimmed: ids.slice(0, n) });
  assert.equal(run(worked).confidence, "MEDIUM");
  assert.equal(withTrims(5).confidence, "MEDIUM");
  assert.equal(withTrims(6).confidence, "LOW");
  assert.equal(withTrims(6).score, run(worked).score);
});

test("questions that cannot apply to this company do not count against coverage", () => {
  const questions = QUESTIONS.filter((q) => ["macro", "valuation"].includes(q.pillar));
  const given = answers("macro", [1, 1, 1, 1]);
  const na = QUESTIONS.filter((q) => q.pillar === "valuation").map((q) => ({
    questionId: q.id, score: null, reason: "Does not apply", sourceIds: ["s1"], notApplicable: true as const,
  }));
  const macroCount = QUESTIONS.filter((q) => q.pillar === "macro").length;
  const r = scoreReport({ questions, answers: [...given, ...na], redFlags: [], sources });
  assert.equal(r.coverage, given.length / macroCount);
  assert.equal(r.pillars.find((p) => p.id === "valuation")!.total, 0);
  assert.equal(r.answers.find((a) => a.questionId === "graham_value")!.notApplicable, true);
});
