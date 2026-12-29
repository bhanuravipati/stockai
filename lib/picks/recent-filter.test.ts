import assert from "node:assert/strict";
import { test } from "node:test";
import type { RecentCompany, RecentRun } from "./recent";
import { filterRuns, NO_FILTER, readFilter, withFilter, type RecentFilter } from "./recent-filter";

const company = (symbol: string, industry: string | null, result: RecentCompany["result"]): RecentCompany => ({ symbol, name: symbol, industry, result });
const runs: RecentRun[] = [
  { id: "1", status: "done", startedAt: "", industries: ["IT", "Banks"], companies: [
    company("A", "IT", { total: 65, verdict: "top_pick", valuation: "overpriced", gap: -0.4 }),
    company("B", "Banks", { total: 64, verdict: "wait", valuation: "underpriced", gap: 0.4 }),
    company("C", "IT", null),
  ] },
  { id: "2", status: "done", startedAt: "", industries: ["Solar"], companies: [company("D", "Solar", { total: 80, verdict: "top_pick", valuation: "unknown", gap: null })] },
];
const shown = (over: Partial<RecentFilter>) => filterRuns(runs, { ...NO_FILTER, ...over }).map((r) => `${r.id}:${r.companies.map((c) => c.symbol).join("")}`);

test("no filter shows everything", () => assert.deepEqual(shown({}), ["1:ABC", "2:D"]));

test("only matching companies stay, and a run with none left goes", () => {
  assert.deepEqual(shown({ industry: "IT" }), ["1:AC"]);
  assert.deepEqual(shown({ min: 65 }), ["1:A", "2:D"]);
  assert.deepEqual(shown({ verdict: "wait" }), ["1:B"]);
  assert.deepEqual(shown({ valuation: "unknown" }), ["2:D"]);
  assert.deepEqual(shown({ industry: "IT", min: 65, verdict: "top_pick" }), ["1:A"]);
  assert.deepEqual(shown({ industry: "Nothing" }), []);
});

test("the choices survive the link, and the page's own choices stay in it", () => {
  const filter: RecentFilter = { industry: "Banks - Regional, Other & Co", min: 65, verdict: "top_pick", valuation: "underpriced" };
  const link = new URLSearchParams(withFilter(new URLSearchParams("hold=long&ind=IT"), filter));
  assert.deepEqual(readFilter(link), filter);
  assert.equal(link.get("hold"), "long");
  assert.equal(link.get("ind"), "IT");
  assert.equal(withFilter(link, NO_FILTER), "hold=long&ind=IT");
});

test("a link that makes no sense is read as no filter", () => {
  assert.deepEqual(readFilter(new URLSearchParams("rmin=abc&rverdict=buy&rval=cheap")), NO_FILTER);
  assert.equal(readFilter(new URLSearchParams("rmin=-5")).min, null);
  assert.equal(readFilter(new URLSearchParams("rmin=101")).min, null);
});
