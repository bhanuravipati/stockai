import assert from "node:assert/strict";
import { test } from "node:test";
import { documentSlots, hasRequired, needsAnnualReport, withoutRequired } from "./document-slots";
import type { DocumentKind } from "./documents-view";

const file = (kind: DocumentKind, name = "mine.pdf") => ({ kind, name, size: 1 });

test("only the annual report is required, and it comes first", () => {
  assert.deepEqual(documentSlots([]).map((s) => [s.kind, s.required]), [
    ["annual_report", true], ["transcript", false], ["presentation", false], ["shareholding", false], ["results_file", false], ["other_document", false],
  ]);
});

test("each added file is shown in its own place", () => {
  const slots = documentSlots([file("transcript", "q2.pdf"), file("transcript", "q1.pdf"), file("other_document")]);
  assert.deepEqual(slots.map((s) => s.files.length), [0, 2, 0, 0, 0, 1]);
});

test("the optional documents never stand in for the annual report", () => {
  assert.equal(hasRequired([file("transcript"), file("presentation"), file("shareholding"), file("other_document")]), false);
  assert.equal(hasRequired([file("annual_report")]), true);
});

test("the companies still without an annual report are named", () => {
  assert.deepEqual(withoutRequired(["AAA", "BBB", "CCC"], { AAA: [file("annual_report")], BBB: [file("transcript")] }), ["BBB", "CCC"]);
  assert.equal(needsAnnualReport(["B Ltd", "C Ltd"]), "Add the annual report of B Ltd and C Ltd. Research cannot start without it.");
});
