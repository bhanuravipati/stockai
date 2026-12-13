import { test } from "node:test";
import assert from "node:assert/strict";
import { stability } from "./stability";
import type { Verdict } from "./types";

const run = (verdict: Verdict, score: number | null) => ({ verdict, score });

test("same verdict and spread of 10 passes", () => {
  assert.deepEqual(stability([run("BULLISH", 20), run("BULLISH", 30), run("BULLISH", 25)]), {
    sameVerdict: true,
    spread: 10,
    passed: true,
  });
});

test("spread of 11 fails", () => {
  assert.equal(stability([run("BULLISH", 20), run("BULLISH", 31)]).passed, false);
});

test("one different verdict fails", () => {
  assert.equal(stability([run("NEUTRAL", 14), run("BULLISH", 15)]).passed, false);
});

test("not enough data every time does not count as stable", () => {
  const result = stability([run("NOT_ENOUGH_DATA", null), run("NOT_ENOUGH_DATA", null)]);
  assert.deepEqual(result, { sameVerdict: true, spread: null, passed: false });
});
