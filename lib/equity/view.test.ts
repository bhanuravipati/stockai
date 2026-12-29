import { test } from "node:test";
import assert from "node:assert/strict";
import { bandLabel, bandTone, categoryOrder, categoryState, evidenceLabel, isSafeSource, sourceHref } from "./view";

test("bands are named without buy or sell wording", () => {
  assert.equal(bandLabel("closer_look"), "Worth a closer look");
  assert.equal(bandLabel("mixed"), "Mixed");
  assert.equal(bandLabel("be_careful"), "Be careful");
  assert.equal(bandLabel("not_enough_data"), "Not enough data");
  assert.equal(bandTone("closer_look"), "gain");
  assert.equal(bandTone("be_careful"), "loss");
  assert.equal(bandTone("not_enough_data"), "muted");
});

test("evidence is named", () => {
  assert.equal(evidenceLabel("strong"), "Strong evidence");
  assert.equal(evidenceLabel("thin"), "Thin evidence");
});

test("categories keep the score design's order", () => {
  assert.deepEqual(categoryOrder, [
    "valuation", "fundamentals", "growth", "resilience", "management", "shareholding", "products", "economy", "analysts",
  ]);
});

test("a category scored 0 is scored; one with no score is not scored", () => {
  assert.equal(categoryState({ score: 0 }), "scored");
  assert.equal(categoryState({ score: null }), "not_scored");
});

test("only http links and local documents are safe", () => {
  assert.equal(isSafeSource("https://example.com/a"), true);
  assert.equal(isSafeSource("/docs/filings/p1.md"), true);
  assert.equal(isSafeSource("javascript:alert(1)"), false);
  assert.equal(isSafeSource("file:///etc/passwd"), false);
  assert.equal(isSafeSource("/docs/../secret"), false);
});

test("a source with an unsafe url gets no link", () => {
  assert.equal(sourceHref({ filePath: "/docs/a.md", sectionId: "s1", title: "A", url: "https://x.test/a" }), "https://x.test/a");
  assert.equal(sourceHref({ filePath: "/docs/a.md", sectionId: "s1", title: "A", url: null }), null);
});
