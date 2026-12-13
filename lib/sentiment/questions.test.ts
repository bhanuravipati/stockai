import { test } from "node:test";
import assert from "node:assert/strict";
import { PACKS, QUESTIONS } from "./questions";

const core = new Set(QUESTIONS.map((q) => q.id));

test("pack question ids are unique and never reuse a core id", () => {
  const ids = Object.values(PACKS).flatMap((p) => p.adds.map((q) => q.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.filter((id) => core.has(id)), []);
});

test("every switched-off id is a core id", () => {
  const off = Object.values(PACKS).flatMap((p) => p.switchesOff);
  assert.deepEqual(off.filter((id) => !core.has(id)), []);
});

test("lender switches off revenue_growth, cash_conversion, debt_level", () => {
  assert.deepEqual(PACKS.lender.switchesOff, ["revenue_growth", "cash_conversion", "debt_level"]);
});
