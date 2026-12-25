import assert from "node:assert/strict";
import { test } from "node:test";
import { AGENT_QUESTIONS } from "@/lib/portfolio/segments";
import { PICK_QUESTIONS } from "./questions";
import { RunInput } from "./types";

test("every question is asked once, by one analyst, and fits the agent's input", () => {
  const ids = PICK_QUESTIONS.map((q) => q.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...new Set(PICK_QUESTIONS.map((q) => q.domain))].sort(), ["business", "growth", "impact", "news"]);
  RunInput.shape.questions.parse(PICK_QUESTIONS);
});

test("the portfolio check's questions are reused word for word", () => {
  for (const q of AGENT_QUESTIONS) assert.equal(PICK_QUESTIONS.find((p) => p.id === q.id)?.text, q.text);
});
