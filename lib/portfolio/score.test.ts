import assert from "node:assert/strict";
import { test } from "node:test";
import { AGENT_QUESTIONS, SEGMENTS, type SegmentId } from "./segments";
import { scoreHealth, sentimentOf } from "./score";
import type { Item, Points } from "./types";

const items = (scores: Partial<Record<SegmentId, Points | null>>): Item[] =>
  SEGMENTS.map((s) => ({ id: s.id, segment: s.id, label: "", text: "", score: scores[s.id] ?? null, sourceIds: ["yahoo"] }));
const all = (n: Points) => items(Object.fromEntries(SEGMENTS.map((s) => [s.id, n])));
const flag = { type: "auditor" as const, detail: "x", sourceIds: ["s1"] };

test("weights add up to 100, with 70 on now and next", () => {
  assert.equal(SEGMENTS.reduce((s, x) => s + x.weight, 0), 100);
  assert.equal(SEGMENTS.filter((s) => s.half === "now").reduce((s, x) => s + x.weight, 0), 70);
  assert.equal(new Set(AGENT_QUESTIONS.map((q) => q.id)).size, AGENT_QUESTIONS.length);
});

test("the five sentiments", () => {
  assert.deepEqual([75, 74, 58, 57, 43, 42, 26, 25].map(sentimentOf), ["very_bullish", "bullish", "bullish", "neutral", "neutral", "bearish", "bearish", "very_bearish"]);
});

test("all good is 100 and confident; all bad is 0", () => {
  const best = scoreHealth(all(2), []);
  assert.equal(best.health, 100);
  assert.equal(best.confidence, "high");
  assert.equal(scoreHealth(all(-2), []).sentiment, "very_bearish");
});

test("the present outweighs the past", () => {
  const s = scoreHealth(items({ news: 2, future: 2, macro: 2, industry: 2, peers: -2, fundamentals: -2 }), []);
  assert.equal(s.health, 70);
  assert.equal(s.nowScore, 100);
  assert.equal(s.recordScore, 0);
  assert.equal(s.confidence, "medium");
});

test("past figures alone never give a sentiment", () => {
  const s = scoreHealth(items({ peers: 2, fundamentals: 2, news: 2 }), []);
  assert.equal(s.sentiment, "not_enough_data");
  assert.equal(s.health, null);
  assert.equal(s.recordScore, 100);
});

test("a serious problem caps good news at neutral, and does not lift bad news", () => {
  const good = scoreHealth(all(2), [flag]);
  assert.equal(good.sentiment, "neutral");
  assert.equal(good.cappedByRedFlag, true);
  assert.equal(scoreHealth(all(-1), [flag]).sentiment, "very_bearish");
});

test("signals that cannot apply are not counted as missing", () => {
  const list = all(1).concat({ id: "debt", segment: "fundamentals", label: "", text: "", score: null, sourceIds: [], notApplicable: true });
  assert.equal(scoreHealth(list, []).segments.find((s) => s.id === "fundamentals")!.total, 1);
});
