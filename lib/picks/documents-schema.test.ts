import assert from "node:assert/strict";
import { test } from "node:test";
import { DOCUMENT_ORDER } from "./document-slots";
import { FoundDocumentSchema } from "./documents-schema";

const document = { kind: "annual_report", title: "ar.pdf", period: "FY26", status: "used", reason: "You added it.", url: null, pages: 140 };

test("accepts what the checker says of a file, for every kind and answer", () => {
  for (const { kind } of DOCUMENT_ORDER) assert.ok(FoundDocumentSchema.safeParse({ ...document, kind }).success, kind);
  for (const status of ["used", "wrong_company", "wrong_period", "wrong_kind", "unreadable"]) assert.ok(FoundDocumentSchema.safeParse({ ...document, status, period: null, pages: 0 }).success, status);
});

test("refuses an unknown kind, a web address and a broken page count", () => {
  for (const bad of [{ kind: "brochure" }, { url: "https://example.com/ar.pdf" }, { pages: -1 }, { pages: 1.5 }]) assert.equal(FoundDocumentSchema.safeParse({ ...document, ...bad }).success, false);
});
