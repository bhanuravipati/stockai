import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { CompanyInput, CompanyOutput, RunInput } from "./types";

const fixturePath = path.join(
  process.cwd(),
  "agents/picks/tests/fixtures/company-output.json"
);

function loadSampleOutput(): Record<string, unknown> {
  return JSON.parse(readFileSync(fixturePath, "utf8")) as Record<string, unknown>;
}

test("CompanyOutput parses the shared Python fixture file", () => {
  const sample = loadSampleOutput();
  const parsed = CompanyOutput.safeParse(sample);
  assert.ok(parsed.success, parsed.success ? "" : parsed.error.message);
  assert.equal(parsed.data.symbol, "M&M");
  assert.equal(parsed.data.sources[0].url, "https://example.com/a");
  assert.equal(parsed.data.sources[1].url, null);
});

test("CompanyOutput rejects an out-of-range score", () => {
  const sample = loadSampleOutput();
  const answers = [
    { questionId: "q1", score: 3, reason: "Too high.", sourceIds: ["s1"] },
  ];
  assert.equal(CompanyOutput.safeParse({ ...sample, answers }).success, false);
});

test("CompanyOutput rejects unsafe URL schemes while allowing null", () => {
  const sample = loadSampleOutput();
  const badSchemes = ["javascript:alert(1)", "file:///etc/passwd", "ftp://example.com/a", "data:text/html,hi"];
  for (const url of badSchemes) {
    const sources = [{ id: "s1", url, title: "Bad" }];
    assert.equal(
      CompanyOutput.safeParse({ ...sample, sources }).success,
      false,
      `expected rejection for ${url}`
    );
  }
  const okSources = [
    { id: "s1", url: "http://example.com/a", title: "HTTP" },
    { id: "s2", url: "https://example.com/b", title: "HTTPS" },
    { id: "s3", url: null, title: "Local file" },
  ];
  assert.equal(CompanyOutput.safeParse({ ...sample, sources: okSources }).success, true);
});

test("CompanyOutput rejects invalid symbols via isSymbol", () => {
  const sample = loadSampleOutput();
  for (const bad of ["", "../etc", "lower", "A/B", "A B", ".."]) {
    assert.equal(
      CompanyOutput.safeParse({ ...sample, symbol: bad }).success,
      false,
      `expected rejection for symbol=${JSON.stringify(bad)}`
    );
  }
  assert.equal(CompanyOutput.safeParse({ ...sample, symbol: "M&M" }).success, true);
  assert.equal(CompanyOutput.safeParse({ ...sample, symbol: "X.BO" }).success, true);
});

test("CompanyInput and RunInput validate valid and invalid shapes", () => {
  const company = {
    symbol: "M&M",
    exchange: "NSE" as const,
    name: "Sample Co",
    sector: "Technology",
    industry: null,
    evidence: [{ id: "e1", text: "ROE is 20%." }],
    headlines: [{ title: "News", url: "https://example.com/news", date: "2026-12-22" }],
  };
  assert.equal(CompanyInput.safeParse(company).success, true);
  assert.equal(CompanyInput.safeParse({ ...company, cashYears: [{ year: "FY26", cash: 10.5, profit: null }] }).success, true);
  assert.equal(CompanyInput.safeParse({ ...company, symbol: "../bad" }).success, false);
  assert.equal(CompanyInput.safeParse({ ...company, exchange: "NASDAQ" }).success, false);
  assert.equal(
    CompanyInput.safeParse({
      ...company,
      headlines: [{ title: "News", url: "javascript:void(0)", date: "2026-12-22" }],
    }).success,
    false
  );

  const run = {
    runId: "run-1",
    today: "2026-12-22",
    previousRunId: null,
    instructions: "",
    questions: [{ id: "q1", domain: "business" as const, text: "Sample question?" }],
    companies: [company],
  };
  assert.equal(RunInput.safeParse(run).success, true);
  assert.equal(RunInput.safeParse({ ...run, companies: [] }).success, false);
  assert.equal(RunInput.safeParse({ ...run, companies: Array(11).fill(company) }).success, false);
  assert.equal(RunInput.safeParse({ ...run, instructions: "x".repeat(501) }).success, false);
  assert.equal(
    RunInput.safeParse({
      ...run,
      questions: [{ id: "q1", domain: "unknown", text: "Bad?" }],
    }).success,
    false
  );
  assert.equal(RunInput.safeParse({ ...run, today: "22-12-2026" }).success, false);
});

test("the explanation of the valuation is optional, as older reports have none", () => {
  const sample = loadSampleOutput();
  const { valuationNote, ...older } = sample;
  assert.ok(valuationNote);
  assert.equal(CompanyOutput.parse(sample).valuationNote?.label, "overpriced");
  assert.equal(CompanyOutput.safeParse(older).success, true);
  assert.equal(CompanyOutput.safeParse({ ...older, valuationNote: null }).success, true);
});
