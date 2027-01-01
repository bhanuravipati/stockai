import assert from "node:assert/strict";
import test from "node:test";
import { readState } from "@/lib/picks/url";
import { analyseLink, cellOf, readyLink, split, type AnalyseRow } from "./analyse";

const now = Date.parse("2027-01-10T10:00:00Z");
const ago = (days: number) => new Date(now - days * 86_400_000).toISOString();
const row = (symbol: string, more: Partial<AnalyseRow> = {}): AnalyseRow => ({ symbol, name: symbol, industry: "Cement", figures: {}, sentiment: null, research: null, picks: null, ...more });
const sentiment = (at: string) => ({ verdict: "BULLISH" as const, score: 30, at });
const research = (at: string) => ({ band: "mixed" as const, score: 50, at });

test("fresh reports are left alone: sentiment for a day, research for a week", () => {
  const rows = [row("A", { sentiment: sentiment(ago(0.5)), research: research(ago(6)) }), row("B", { sentiment: sentiment(ago(2)), research: research(ago(8)) }), row("C")];
  assert.deepEqual(split("sentiment", rows, now), { start: ["B", "C"], fresh: ["A"] });
  assert.deepEqual(split("research", rows, now), { start: ["B", "C"], fresh: ["A"] });
});

test("the link to Ready to Buy opens its review with these companies and their industries", () => {
  const link = readyLink("ROE > 15", [row("A"), row("M&M", { industry: "Autos, Trucks" }), row("B"), row("N", { industry: null })]);
  const state = readState(new URL(link, "http://x").searchParams);
  assert.deepEqual(state.pick, ["A", "M&M", "B"], "one without an industry cannot be chosen there");
  assert.deepEqual(state.ind, ["Cement", "Autos, Trucks"]);
  assert.equal(state.q, "ROE > 15");
  assert.equal(state.review, true);
});

test("the page's link keeps the industry filter and the saved screen", () => {
  const params = new URL(analyseLink({ q: "P/E < 20 AND ROE > 15", in: "banks", screen: "s1" }), "http://x").searchParams;
  assert.deepEqual([...params], [["q", "P/E < 20 AND ROE > 15"], ["in", "banks"], ["screen", "s1"]]);
});

test("a cell shows the run under way, then the report; an old failure gives way to a newer report", () => {
  const job = (state: "queued" | "running" | "done" | "failed") => ({ symbol: "A", state, startedAt: ago(1), steps: { one: "done", two: "working", three: "waiting" } as const, error: "no credit" });
  const saved = sentiment(ago(3));
  assert.deepEqual(cellOf(job("queued"), saved), { kind: "queued" });
  assert.deepEqual(cellOf(job("running"), saved), { kind: "running", step: 2, of: 3 });
  assert.deepEqual(cellOf(job("failed"), saved), { kind: "failed", error: "no credit", report: saved }, "the earlier report stays in reach");
  assert.deepEqual(cellOf(job("failed"), sentiment(ago(0))), { kind: "report", report: sentiment(ago(0)) });
  assert.deepEqual(cellOf(job("done"), saved), { kind: "report", report: saved });
  assert.deepEqual(cellOf(undefined, null), { kind: "none" });
});
