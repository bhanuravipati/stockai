import assert from "node:assert/strict";
import { test } from "node:test";
import { COMPANY_STEPS, finishedSteps } from "./run-view";

test("a finished company has finished every step, even one added after it was saved", () => {
  const done = COMPANY_STEPS.filter((s) => s !== "value");
  assert.deepEqual(finishedSteps({ state: "done", done }), [...COMPANY_STEPS]);
  assert.deepEqual(finishedSteps({ state: "working", done: ["documents"] }), ["documents"]);
});
