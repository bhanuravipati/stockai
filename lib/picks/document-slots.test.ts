import assert from "node:assert/strict";
import { test } from "node:test";
import { documentSlots, documentsReady, missingKinds } from "./document-slots";
import type { DocumentsReport, FoundDocument } from "./documents-view";

const file = (kind: FoundDocument["kind"], name = "mine.pdf") => ({ kind, name, size: 1 });
const doc = (kind: FoundDocument["kind"], over: Partial<FoundDocument> = {}): FoundDocument => ({ kind, title: "T", period: "FY26", status: "used", reason: "r", url: "https://a.b/c.pdf", pages: 3, ...over });
const report = (documents: FoundDocument[]): DocumentsReport => ({ symbol: "AAA", name: "A", documents, missing: [], notes: [] });

test("before anything is added every document is asked for", () => {
  const slots = documentSlots([], null);
  assert.deepEqual(slots.map((s) => s.kind), ["annual_report", "transcript", "presentation", "shareholding"]);
  assert.ok(slots.every((s) => s.state === "asked"));
});

test("an added file fills its place, and the search only has the rest to look for", () => {
  assert.equal(documentSlots([file("transcript")], null)[1].state, "yours");
  assert.deepEqual(missingKinds([file("transcript")], null), ["annual_report", "presentation"]);
});

test("after a search a place is found or not found; refused files do not count", () => {
  const slots = documentSlots([file("transcript")], report([doc("annual_report"), doc("presentation", { status: "wrong_company" })]));
  assert.deepEqual(slots.map((s) => s.state), ["found", "yours", "not_found", "not_found"]);
  assert.equal(slots[0].found[0].title, "T");
});

test("the user's own file is not listed a second time as found", () => {
  const slots = documentSlots([file("transcript")], report([doc("transcript", { title: "mine.pdf", url: null }), doc("transcript", { title: "Older call" })]));
  assert.deepEqual(slots[1].found.map((d) => d.title), ["Older call"]);
});

test("research waits until each company is complete, searched for or skipped", () => {
  const all = (["annual_report", "transcript", "presentation", "shareholding"] as const).map((k) => file(k));
  const files = { AAA: all, BBB: [] };
  assert.equal(documentsReady(["AAA", "BBB"], files, {}, false), false);
  assert.equal(documentsReady(["AAA", "BBB"], files, { BBB: report([]) }, false), true);
  assert.equal(documentsReady(["AAA", "BBB"], files, {}, true), true);
});

test("the shareholding pattern is optional: it never counts as missing or holds up research", () => {
  const three = (["annual_report", "transcript", "presentation"] as const).map((k) => file(k));
  assert.equal(documentSlots([], null)[3].optional, true);
  assert.deepEqual(missingKinds(three, null), []);
  assert.equal(documentsReady(["AAA"], { AAA: three }, {}, false), true);
});
