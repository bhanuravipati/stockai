import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { outcome, questionsFrom, READER, REPORTS } from "./our-research";

const evals = (name: string) => readFileSync(`agents/picks/evals/${name}`, "utf8");
const [asked, before, after] = ["pages.json", "pages_before.json", "pages_result.json"].map((f) => JSON.parse(evals(f)));

test("the Research page counts what the test files say", () => {
  const all = questionsFrom(asked, before, after);
  assert.equal(all.length, after.all.questions);
  const shown = all.filter((q) => q.now).length;
  assert.equal(Math.round((100 * shown) / all.length), after.all.shown);
  assert.equal(all.filter((q) => outcome(q) === "gained").length + all.filter((q) => q.was).length, shown, "nothing found before was lost");
});

test("the figures typed in are the ones in the experiment log", () => {
  const log = evals("EXPERIMENTS.md");
  const [small, large] = REPORTS;
  for (const r of REPORTS) assert.equal(r.right + r.flawed + r.wrong + r.blank, 54);
  assert.match(log, new RegExp(`\\*\\*Right\\*\\* \\| ${small.right} \\(63%\\) \\| \\*\\*${large.right} \\(80%\\)\\*\\*`));
  assert.match(log, new RegExp(`Average cost \\| \\$${small.cost} \\| \\$${large.cost}`));
  assert.match(log, new RegExp(`months-1 \\| \\*\\*69\\*\\* \\| \\*\\*${READER.right}\\*\\*`));
});
