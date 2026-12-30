import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  checkPickUpload,
  isDocumentKind,
  kindLimit,
  listUploads,
  removeUpload,
  storeUpload,
  uploadFilePath,
  uploadFolder,
  uploadsRoot,
} from "./uploads";

const PDF_BYTES = Buffer.from("%PDF-1.4\n%sample\n");

async function withTempDir(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "picks-uploads-"));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("uploadsRoot defaults under agents/picks/uploads and honors PICKS_UPLOADS_DIR", () => {
  assert.equal(uploadsRoot(null, {}), path.resolve(process.cwd(), "agents/picks/uploads"));
  assert.equal(uploadsRoot(null, { PICKS_UPLOADS_DIR: "/custom/uploads" }), path.resolve("/custom/uploads"));
});

test("isDocumentKind and kindLimit match the six kinds", () => {
  for (const kind of ["annual_report", "transcript", "presentation", "shareholding", "results_file", "other_document"] as const) {
    assert.equal(isDocumentKind(kind), true);
  }
  assert.equal(isDocumentKind("brochure"), false);
  assert.equal(kindLimit("transcript"), 2);
  assert.equal(kindLimit("annual_report"), 1);
  assert.equal(kindLimit("presentation"), 1);
  assert.equal(kindLimit("shareholding"), 1);
  assert.equal(kindLimit("results_file"), 2);
  assert.equal(kindLimit("other_document"), 3);
});

test("uploadFolder and uploadFilePath enforce symbol, kind, safe filename, and root containment", async () => {
  await withTempDir(async (root) => {
    const folder = uploadFolder(root, "M&M", "annual_report");
    assert.equal(folder, path.join(path.resolve(root), "M&M", "annual_report"));

    assert.throws(() => uploadFolder(root, "../evil", "annual_report"));
    assert.throws(() => uploadFolder(root, "lower", "annual_report"));
    assert.throws(() => uploadFolder(root, "A/B", "annual_report"));
    assert.throws(() => uploadFolder(root, "ABC", "other" as "annual_report"));

    const filePath = uploadFilePath(root, "M&M", "annual_report", "report.PDF");
    assert.equal(filePath, path.join(path.resolve(root), "M&M", "annual_report", "report.pdf"));

    // Directory traversal components are stripped by safeFileName and remain inside root
    const cleaned = uploadFilePath(root, "ABC", "transcript", "../../secret.pdf");
    assert.equal(cleaned, path.join(path.resolve(root), "ABC", "transcript", "secret.pdf"));

    // Non-PDF and empty/hidden names are rejected
    assert.throws(() => uploadFilePath(root, "ABC", "annual_report", "notes.txt"));
    assert.throws(() => uploadFilePath(root, "ABC", "annual_report", ""));
    assert.throws(() => uploadFilePath(root, "ABC", "annual_report", ".pdf"));
    assert.throws(() => uploadFilePath(root, "ABC", "annual_report", ".."));
  });
});

test("storeUpload replaces oldest when kind is full and keeps up to 2 transcripts", async () => {
  await withTempDir(async (root) => {
    const tmp1 = path.join(root, ".tmp-1.pdf");
    const tmp2 = path.join(root, ".tmp-2.pdf");
    const tmp3 = path.join(root, ".tmp-3.pdf");
    await writeFile(tmp1, Buffer.from("%PDF-1.4\nfirst\n"));
    await writeFile(tmp2, Buffer.from("%PDF-1.4\nsecond\n"));
    await writeFile(tmp3, Buffer.from("%PDF-1.4\nthird\n"));

    await storeUpload(root, "ALPHA", "transcript", tmp1, "q1.pdf");
    const firstPath = uploadFilePath(root, "ALPHA", "transcript", "q1.pdf");
    const oldTime = new Date(Date.now() - 60_000);
    await utimes(firstPath, oldTime, oldTime);

    await storeUpload(root, "ALPHA", "transcript", tmp2, "q2.pdf");
    let files = await listUploads(root, "ALPHA");
    assert.deepEqual(
      files.map((f) => f.name).sort(),
      ["q1.pdf", "q2.pdf"]
    );

    // 3rd transcript replaces oldest (q1.pdf)
    await storeUpload(root, "ALPHA", "transcript", tmp3, "q3.pdf");
    files = await listUploads(root, "ALPHA");
    assert.deepEqual(
      files.map((f) => f.name).sort(),
      ["q2.pdf", "q3.pdf"]
    );
    assert.match((await readFile(uploadFilePath(root, "ALPHA", "transcript", "q3.pdf"))).toString(), /third/);

    // Annual report allows only 1
    const ar1 = path.join(root, ".tmp-ar1.pdf");
    const ar2 = path.join(root, ".tmp-ar2.pdf");
    await writeFile(ar1, PDF_BYTES);
    await writeFile(ar2, PDF_BYTES);
    await storeUpload(root, "ALPHA", "annual_report", ar1, "fy25.pdf");
    await storeUpload(root, "ALPHA", "annual_report", ar2, "fy26.pdf");
    const annuals = (await listUploads(root, "ALPHA")).filter((f) => f.kind === "annual_report");
    assert.deepEqual(annuals.map((f) => f.name), ["fy26.pdf"]);

    // removeUpload deletes cleanly
    const afterDelete = await removeUpload(root, "ALPHA", "annual_report", "fy26.pdf");
    assert.equal(afterDelete.some((f) => f.kind === "annual_report"), false);
  });
});

test("only the results data file may be XML, and it must be", () => {
  const xml = Buffer.from("<xbrl/>");
  assert.equal(checkPickUpload("results_file", { name: "r.XML", bytes: xml }), null);
  assert.match(checkPickUpload("results_file", { name: "r.pdf", bytes: Buffer.from("%PDF-1.7") }) ?? "", /ends in \.xml/);
  assert.match(checkPickUpload("results_file", { name: "r.xml", bytes: Buffer.alloc(0) }) ?? "", /empty/);
  assert.match(checkPickUpload("results_file", { name: "r.xml", bytes: xml, size: 6 * 1024 * 1024 }) ?? "", /too large/);
  assert.match(checkPickUpload("annual_report", { name: "r.xml", bytes: xml }) ?? "", /Only PDF/);
});

test("only the shareholding pattern may be an Excel or CSV file, and it replaces the one before it", async () => {
  const zip = Buffer.from("PK\u0003\u0004rest", "latin1");
  assert.equal(checkPickUpload("shareholding", { name: "h.XLSX", bytes: zip }), null);
  assert.equal(checkPickUpload("shareholding", { name: "h.csv", bytes: Buffer.from("Promoters,60") }), null);
  assert.equal(checkPickUpload("shareholding", { name: "h.pdf", bytes: Buffer.from("%PDF-1.7") }), null);
  assert.match(checkPickUpload("shareholding", { name: "h.xlsx", bytes: Buffer.from("hello") }) ?? "", /not an Excel file/);
  assert.match(checkPickUpload("shareholding", { name: "h.xls", bytes: zip }) ?? "", /save it as \.xlsx/i);
  assert.match(checkPickUpload("annual_report", { name: "h.xlsx", bytes: zip }) ?? "", /Only PDF/);
  assert.match(checkPickUpload("shareholding", { name: "h.csv", bytes: Buffer.alloc(0) }) ?? "", /empty/);
  await withTempDir(async (root) => {
    const put = async (name: string) => {
      const temp = path.join(root, "t");
      await writeFile(temp, "x");
      return (await storeUpload(root, "ABC", "shareholding", temp, name)).map((f) => f.name);
    };
    assert.deepEqual(await put("a.pdf"), ["a.pdf"]);
    assert.deepEqual(await put("b.xlsx"), ["b.xlsx"]);
    assert.deepEqual(await removeUpload(root, "ABC", "shareholding", "b.xlsx"), []);
    assert.throws(() => uploadFilePath(root, "ABC", "transcript", "b.xlsx"));
  });
});
