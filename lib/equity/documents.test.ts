import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { checkUpload, companyFolder, safeFileName, MAX_FILES, MAX_BYTES } from "./documents";

const pdf = Buffer.from("%PDF-1.7\n...");

test("a file name cannot climb out of the folder or hide", () => {
  assert.equal(safeFileName("../../etc/Annual Report 2025.pdf"), "Annual Report 2025.pdf");
  assert.equal(safeFileName("C:\\x\\y\\deck.PDF"), "deck.pdf");
  assert.equal(safeFileName(".hidden.pdf"), "hidden.pdf");
  assert.equal(safeFileName("a<b>:c?.pdf"), "a_b__c_.pdf");
});

test("the company folder is inside the documents folder, for plain symbols only", () => {
  const root = path.resolve("docs-root");
  assert.equal(companyFolder(root, "MUTHOOTFIN"), path.join(root, "MUTHOOTFIN"));
  assert.throws(() => companyFolder(root, "../x"));
  assert.throws(() => companyFolder(root, "A.NS"));
});

test("only real PDFs under the size and count limits are accepted", () => {
  assert.equal(checkUpload({ name: "a.pdf", bytes: pdf }, 0), null);
  assert.match(checkUpload({ name: "a.txt", bytes: pdf }, 0)!, /PDF/);
  assert.match(checkUpload({ name: "a.pdf", bytes: Buffer.from("MZ not a pdf") }, 0)!, /not a PDF/);
  assert.match(checkUpload({ name: "a.pdf", bytes: Buffer.alloc(0) }, 0)!, /empty/);
  assert.match(checkUpload({ name: "a.pdf", bytes: pdf, size: MAX_BYTES + 1 }, 0)!, /too large/);
  assert.match(checkUpload({ name: "a.pdf", bytes: pdf }, MAX_FILES)!, /at most/i);
});
