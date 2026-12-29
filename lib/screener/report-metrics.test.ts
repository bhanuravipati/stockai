import assert from "node:assert/strict";
import { test } from "node:test";
import { getPeerColumn, PEER_COLUMNS, formatPeerValue, resolvePeerColumns } from "../peer-columns";
import { scoresFrom, usesReports, withScores } from "../picks/report-metrics";
import { GROUPS } from "../picks/score";
import type { ValuationFacts } from "../picks/score-types";
import type { WinnerCard } from "../picks/winners";
import type { PeerMetrics } from "../yfinance";
import { compileScreen, evaluateRow } from "./evaluator";

const passes = (query: string, row: Partial<PeerMetrics>) => {
  const compiled = compileScreen(query);
  assert.ok(compiled.ok, query);
  return evaluateRow(compiled.plan.rowAst, { symbol: "A", name: "A", ...row });
};
const facts = (...prices: number[]): ValuationFacts => ({ price: 100, pricedAt: "", leaders: [], checks: [], assumes: null, analystTarget: null, cashRange: null, views: prices.map((price) => ({ id: "past", price, basis: "" })) });
const card = (score: number, valuation?: ValuationFacts): WinnerCard => ({
  symbol: "A", name: "A", industry: "X", reused: false, groups: GROUPS.map(({ id }) => ({ id, score, items: [] })), risk: { marketCap: 1e12, beta: 1, betaIndex: "nifty", debtToEquity: 10, financial: false }, redFlags: [], objections: [],
  research: { answers: [], documents: [] }, headline: null, caseAgainst: null, removedByReview: 0, pricedAt: "", researchedAt: "", valuation,
});

test("our two metrics can be screened, in the units shown", () => {
  assert.equal(passes("Confidence Score > 65", { confidenceScore: 65 }), false);
  assert.equal(passes("Confidence Score > 65", { confidenceScore: 66 }), true);
  assert.equal(passes("Fair Price Gap > 25", { fairPriceGap: 0.32 }), true);
  assert.equal(formatPeerValue(getPeerColumn("confidenceScore")!, 66), "66");
});

test("a company with no report never passes, whichever way the condition points", () => {
  for (const query of ["Confidence Score > 65", "Confidence Score < 50", "Fair Price Gap > 25", "Fair Price Gap < 0"]) assert.equal(passes(query, {}), false);
});

test("the newest report wins, even when an older one scored higher", () => {
  const found = scoresFrom([{ card: card(81), at: "2026-12-01" }, { card: card(52), at: "2026-12-20" }, { card: card(90), at: "2026-11-01" }]).get("A");
  assert.equal(found?.confidenceScore, 52);
  assert.equal(found?.reportedAt, "2026-12-20");
});

test("the gap is left empty when the methods disagree or cannot tell", () => {
  const gap = (v?: ValuationFacts) => scoresFrom([{ card: card(50, v), at: "x" }]).get("A")!.fairPriceGap;
  assert.equal(gap(facts(130, 134)), 0.32);
  assert.equal(gap(facts(60, 98, 140)), undefined);
  assert.equal(gap(facts(130)), undefined);
  assert.equal(gap(undefined), undefined);
});

test("scores are added to copies, for the companies that have them", () => {
  const rows = [{ symbol: "A", name: "A" }, { symbol: "B", name: "B" }];
  const [a, b] = withScores<PeerMetrics>(rows, new Map([["A", { confidenceScore: 70, reportedAt: "x" }]]));
  assert.equal(a.confidenceScore, 70);
  assert.equal(b.confidenceScore, undefined);
  assert.ok(!("confidenceScore" in rows[0]));
});

test("they stay out of the list that fills the snapshot table and the Peers tab", () => {
  assert.ok(!PEER_COLUMNS.some((c) => c.key === "confidenceScore" || c.key === "fairPriceGap"));
  assert.deepEqual(resolvePeerColumns(["fairPriceGap", "roe"]).map((c) => c.key), ["roe", "fairPriceGap"]);
  assert.equal(usesReports(["roe", "fairPriceGap"]), true);
  assert.equal(usesReports(["roe"]), false);
});
