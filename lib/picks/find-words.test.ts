import assert from "node:assert/strict";
import { test } from "node:test";
import { findWords, MOST_HITS, wordsPattern } from "./find-words";

const page = (id: string, text: string) => ({ id, title: `x.pdf, FY26, page ${id}`, kind: "annual_report", text });

test("finds the words across line breaks, in any case, with what stands around them", () => {
  const { total, pages, hits } = findWords([page("s1", "Our Top\nFive  customers gave 41%."), page("s2", "nothing")], "top five customers");
  assert.deepEqual([total, pages, hits[0].before, hits[0].match, hits[0].after], [1, 1, "Our ", "Top Five customers", " gave 41%."]);
});

test("whole words only, so Note 17 is not Note 170, and signs are plain text", () => {
  assert.equal(findWords([page("s1", "Note 170 and Note 17(a)")], "note 17").total, 1);
  assert.equal(findWords([page("s1", "a.*b")], ".*").total, 0);
  assert.equal(wordsPattern("₹ —"), null);
});

test("every match is counted even when not all are listed", () => {
  const { total, pages, hits } = findWords([page("s1", "debt ".repeat(60)), page("s2", "debt")], "debt");
  assert.deepEqual([total, pages, hits.length], [61, 2, MOST_HITS]);
});
