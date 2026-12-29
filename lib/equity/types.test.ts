import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EquityReportSchema, parseEquityReport } from "./types";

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
  assert.equal(parseEquityReport(base).score, null);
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

const outlook = {
  industry: "Machinery", outlook: "positive", cycleStage: "expansion", summary: [claim], demand: [claim],
  regulation: [], competition: [], peerTrends: [],
  drivers: [{ name: "Orders", direction: "tailwind", transmission: "More work.", citations: [cite] }], gaps: ["Market share."],
};

test("an industry outlook is accepted, and older reports have none", () => {
  assert.equal(parseEquityReport({ ...base, industryOutlook: outlook }).industryOutlook?.outlook, "positive");
  assert.equal(parseEquityReport({ ...base, industryOutlook: null }).industryOutlook, null);
  assert.equal(parseEquityReport(base).industryOutlook, null);
});

test("an industry claim without a source, or an unknown outlook, is rejected", () => {
  const uncited = { ...outlook, demand: [{ text: "t", citations: [] }] };
  assert.throws(() => parseEquityReport({ ...base, industryOutlook: uncited }), /industryOutlook/);
  assert.throws(() => parseEquityReport({ ...base, industryOutlook: { ...outlook, outlook: "buy" } }), /industryOutlook/);
});

test("a conflict between the industry and management is accepted", () => {
  const clash = { between: ["industry", "sentiment"], description: "d", resolved: false, resolution: "r" };
  assert.deepEqual(parseEquityReport({ ...base, contradictions: [clash] }).contradictions[0].between, ["industry", "sentiment"]);
});

test("every fixed list of values matches the agent's own", () => {
  // A value the agent can send and this schema refuses would throw away a paid run.
  const python = ["findings", "plan", "report", "score"].map((f) => readFileSync(`agents/equity/equity_agent/schemas/${f}.py`, "utf8")).join("\n");
  const agent = (name: string) => {
    const found = [...python.matchAll(new RegExp(`^\\s*${name}\\s*[:=]\\s*(?:list\\[)?Literal\\[([^\\]]+)\\]`, "gm"))].at(-1);
    assert.ok(found, `${name} is not in the agent's schemas`);
    return [...found[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
  };
  const r = EquityReportSchema.shape;
  const outlook = r.industryOutlook.unwrap().unwrap().shape;
  const score = r.score.unwrap().unwrap().shape;
  const category = score.categories.element.shape;
  const ours: Record<string, readonly string[]> = {
    Domain: r.contradictions.element.shape.between.element.options,
    Confidence: r.confidence.options,
    Basis: r.metrics.element.shape.basis.options,
    Outlook: outlook.outlook.options,
    CycleStage: outlook.cycleStage.options,
    direction: r.drivers.element.shape.direction.options,
    company_type: r.classification.shape.companyType.options,
    CategoryId: category.id.options,
    by: category.signals.unwrap().element.shape.by.unwrap().options,
    band: score.band.options,
    evidence: score.evidence.options,
    verification_status: r.verificationStatus.options,
  };
  for (const [name, values] of Object.entries(ours)) assert.deepEqual([...values].sort(), agent(name), name);
  assert.deepEqual([...r.stance.options].sort(), ["bearish", "bullish", "neutral"]);
});
