import assert from "node:assert/strict";
import { test } from "node:test";
import { evidenceLabels } from "./labels";

test("every id a written point can rest on has a plain name", () => {
  const labels = evidenceLabels(
    [{ id: "roe", text: "Return on equity: 30.0%, better than most." }],
    [{ id: "cash_backed", text: "Has profit turned into cash?" }, { id: "news_flow", text: "x" }, { id: "own_question", text: "Something new?" }],
    { objections: [{ id: "objection_1" }], redFlags: [{}, {}] },
  );
  assert.equal(labels.roe, "Return on equity");
  assert.equal(labels.cash_backed, "Cash behind the profit");
  assert.equal(labels.news_flow, "Recent news");
  assert.equal(labels.own_question, "Something new?");
  assert.equal(labels.objection_1, "Objection 1");
  assert.equal(labels.flag_2, "Serious problem 2");
});
