import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEquityReport } from "./types";

const cite = { filePath: "/docs/a.md", sectionId: "s1", excerpt: "x" };
const claim = { text: "t", citations: [cite] };
const base = {
  stance: "neutral", confidence: "medium", executiveSummary: [claim], thesisFor: [claim], thesisAgainst: [claim],
  whatWouldChange: ["a"], expectNext: [], symbol: "ABC", companyName: "Abc Ltd", exchange: "NSE", asOf: "2026-12-19",
  classification: { sector: "s", industry: "i", companyType: "general", family: "other", reason: "r" },
  metrics: [], drivers: [], guidance: [], contradictions: [], notCovered: [],
  sources: [{ filePath: "/docs/a.md", sectionId: "s1", title: "A", url: null, period: null }],
  verificationStatus: "verified", disclaimer: "d", model: "m", usage: { inputTokens: 1 },
};
const score = {
  overall: 70, band: "closer_look", evidence: "partial", coverage: 80, warnings: [], notes: [],
  categories: [{ id: "valuation", label: "Undervalued", weight: 25, score: 60, missing: [],
    signals: [{ label: "P/E", value: "12", comparedWith: "sector 20", points: 70, by: "rule", citations: [cite] }] }],
};

test("a saved report from before scoring is accepted", () => {
  assert.equal(parseEquityReport(base).score, undefined);
});

test("a report with a score is accepted", () => {
  assert.equal(parseEquityReport({ ...base, score }).score?.overall, 70);
});

test("bad agent output is rejected", () => {
  assert.throws(() => parseEquityReport({ ...base, score: { ...score, overall: 120 } }), /score/);
  assert.throws(() => parseEquityReport({ ...base, stance: "buy" }), /stance/);
});

test("a source link that is neither http nor a local document is rejected", () => {
  for (const url of ["javascript:alert(1)", "file:///etc/passwd"]) {
    assert.throws(() => parseEquityReport({ ...base, sources: [{ ...base.sources[0], url }] }), /sources/);
  }
});
