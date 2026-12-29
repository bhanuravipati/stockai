import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { askable, readPage } from "./ask-files";

let root = "";
const company = (symbol: string) => ({ symbol, exchange: "NSE", name: `${symbol} Ltd`, sector: null, industry: null, evidence: [], headlines: [] });

before(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "picks-ask-"));
  await mkdir(path.join(root, "run1", "AAA", "documents"), { recursive: true });
  const write = (file: string, data: unknown) => writeFile(path.join(root, "run1", file), JSON.stringify(data));
  await write("input.json", { runId: "run1", today: "2026-12-29", previousRunId: null, instructions: "", questions: [{ id: "q", domain: "business", text: "?" }], companies: [company("AAA"), company("BBB")] });
  await write("AAA/documents/pages.json", { s1: "annual_report" });
  await write("AAA/sources.json", { prefix: "s", sources: [{ id: "s1", url: "file:a.pdf", title: "a.pdf, FY26, page 1" }, { id: "s2", url: "https://x.example", title: "News" }], passages: { s1: "Revenue 1,200", s2: "From the web" }, read: [] });
});
after(() => rm(root, { recursive: true, force: true }));

test("only companies with saved pages can be asked", async () => {
  assert.deepEqual(await askable(root, "run1"), [{ symbol: "AAA", name: "AAA Ltd", pages: 1 }]);
  assert.deepEqual(await askable(root, "gone"), []);
});

test("a page of the documents opens; a web page, a missing one and a path do not", async () => {
  assert.deepEqual(await readPage(root, "run1", "AAA", "s1"), { title: "a.pdf, FY26, page 1", kind: "annual_report", text: "Revenue 1,200" });
  for (const [run, symbol, page] of [["run1", "AAA", "s2"], ["run1", "AAA", "__proto__"], ["run1", "BBB", "s1"], ["..", "AAA", "s1"], ["run1", "../AAA", "s1"]]) {
    assert.equal(await readPage(root, run, symbol, page), null);
  }
});
