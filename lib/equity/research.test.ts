import { test } from "node:test";
import assert from "node:assert/strict";
import { parseReport, runEquityResearch } from "./research";
import { parseStep } from "./progress";
import { sample } from "./sample";

const input = { symbol: "ALPHA", name: "Alpha Industries Limited", exchange: "NSE", sector: null, industry: null, today: "2026-12-19" };
const says = (code: number, stdout: string, stderr = "") => async (_: string, onLine?: (line: string) => void) => {
  stderr.split("\n").forEach((line) => onLine?.(line));
  return { code, stdout, stderr };
};

test("a good report comes back whole", async () => {
  const report = await runEquityResearch(input, { run: says(0, JSON.stringify(sample())) });
  assert.equal(report.score?.overall, 58);
  assert.equal(report.expectNext.length, 1);
});

test("bad agent output is rejected", async () => {
  await assert.rejects(runEquityResearch(input, { run: says(0, "not json") }), /unreadable/i);
  await assert.rejects(runEquityResearch(input, { run: says(0, JSON.stringify({ ...sample(), stance: "buy" })) }), /unreadable/i);
  const high = sample();
  high.score!.overall = 140;
  assert.throws(() => parseReport(high));
});

test("a report about another company is rejected", async () => {
  await assert.rejects(runEquityResearch(input, { run: says(0, JSON.stringify({ ...sample(), symbol: "BETA" })) }), /BETA/);
});

test("a source link that is neither http nor a local document is rejected", () => {
  const source = sample().sources[0];
  assert.throws(() => parseReport({ ...sample(), sources: [{ ...source, url: "javascript:alert(1)" }] }));
  assert.throws(() => parseReport({ ...sample(), sources: [{ ...source, filePath: "C:/secrets.txt" }] }));
  assert.equal(parseReport({ ...sample(), sources: [{ ...source, url: null }] }).sources[0].url, null);
});

test("a report from before the score still opens", () => {
  const old: Partial<ReturnType<typeof sample>> = sample();
  delete old.score;
  delete old.expectNext;
  const report = parseReport(old);
  assert.equal(report.score, null);
  assert.deepEqual(report.expectNext, []);
});

test("the agent's error is shown without progress lines", async () => {
  const stderr = 'PROGRESS {"step": "plan", "state": "working"}\nResearch failed: no figures';
  const seen: string[] = [];
  await assert.rejects(
    runEquityResearch(input, { run: says(1, "", stderr), onProgress: (step, state) => seen.push(`${step} ${state}`) }),
    (error: Error) => error.message === "Research failed: no figures"
  );
  assert.deepEqual(seen, ["plan working"]);
});

test("only known steps count as progress", () => {
  assert.deepEqual(parseStep('PROGRESS {"step": "verify", "state": "done"}'), { step: "verify", state: "done" });
  assert.equal(parseStep('PROGRESS {"step": "company", "state": "done"}'), null);
  assert.equal(parseStep("PROGRESS {oops"), null);
});

test("the documents folder is handed to the agent", async () => {
  let sent = "";
  const run = async (stdin: string) => ((sent = stdin), { code: 0, stdout: JSON.stringify(sample()), stderr: "" });
  await runEquityResearch({ ...input, docsDir: "C:/docs/ALPHA" }, { run });
  assert.equal(JSON.parse(sent).docsDir, "C:/docs/ALPHA");
});

test("the industry step counts as progress", () => {
  assert.deepEqual(parseStep('PROGRESS {"step": "industry", "state": "working"}'), { step: "industry", state: "working" });
});
