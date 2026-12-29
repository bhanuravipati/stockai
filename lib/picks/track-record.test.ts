import assert from "node:assert/strict";
import { test } from "node:test";
import { indiaDay, outcome, trackRecord, type TrackReport } from "./track-record";

const closes = (...days: [string, number][]) => days.map(([date, close]) => ({ date, close }));
const report = (over: Partial<TrackReport> = {}): TrackReport => ({ runId: "r1", symbol: "AAA", name: "A Ltd", verdict: "top_pick", score: 70, date: "2026-01-01", ...over });

// Worked by hand: 200 to 230 is up 15%; 25,000 to 26,000 is up 4%.
const SHARE = closes(["2025-12-31", 150], ["2026-01-02", 200], ["2026-01-30", 230], ["2026-02-02", 300]);
const NIFTY = closes(["2025-12-31", 20000], ["2026-01-02", 25000], ["2026-01-30", 26000], ["2026-02-02", 30000]);

test("a result runs from the first close after the report to the last close by the due day", () => {
  const found = outcome("2026-01-01", 30, SHARE, NIFTY, "2026-02-01"); // due 31 January, a Saturday
  assert.equal(found.state, "done");
  assert.ok(found.state === "done" && Math.abs(found.share - 0.15) < 1e-9 && Math.abs(found.nifty - 0.04) < 1e-9);
});

test("a result waits until its day is over, and says when that is", () => {
  assert.deepEqual(outcome("2026-01-01", 30, SHARE, NIFTY, "2026-01-31"), { state: "due", on: "2026-01-31" });
  assert.equal(outcome("2026-01-01", 30, SHARE, NIFTY, "2026-02-01").state, "done");
  assert.deepEqual(outcome("2026-01-01", 365, SHARE, NIFTY, "2026-02-01"), { state: "due", on: "2027-01-01" });
});

test("both sides start on the same day", () => {
  const listedLater = closes(["2026-01-05", 100], ["2026-01-30", 110]);
  const index = closes(["2026-01-02", 100], ["2026-01-05", 200], ["2026-01-30", 220]);
  const found = outcome("2026-01-01", 30, listedLater, index, "2026-02-01");
  assert.ok(found.state === "done" && Math.abs(found.nifty - 0.1) < 1e-9);
});

test("a share that stopped trading, or has no prices, is missing and not a result", () => {
  const missing = { state: "missing" };
  assert.deepEqual(outcome("2026-01-01", 30, null, NIFTY, "2026-02-01"), missing);
  assert.deepEqual(outcome("2026-01-01", 30, [], NIFTY, "2026-02-01"), missing);
  assert.deepEqual(outcome("2026-01-01", 30, SHARE, null, "2026-02-01"), missing);
  assert.deepEqual(outcome("2026-01-01", 30, closes(["2026-01-02", 200], ["2026-01-12", 90]), NIFTY, "2026-02-01"), missing, "the last price is 19 days before the due day");
  assert.deepEqual(outcome("2026-01-01", 30, closes(["2026-01-30", 230]), NIFTY, "2026-02-01"), missing, "no price near the report");
});

test("each verdict is summed up with its failures", () => {
  const prices = new Map([["AAA", SHARE], ["BBB", closes(["2026-01-02", 100], ["2026-01-30", 90])], ["CCC", null]]);
  const { summary, rows } = trackRecord([report(), report({ symbol: "BBB" }), report({ symbol: "CCC" }), report({ symbol: "AAA", runId: "r2", verdict: "skip" })], prices, NIFTY, "2026-02-01");
  const picks = summary.find((s) => s.verdict === "top_pick" && s.days === 30)!;
  assert.deepEqual([picks.count, picks.ahead, picks.missing], [2, 1, 1]);
  assert.ok(Math.abs(picks.share! - 0.025) < 1e-9 && Math.abs(picks.nifty! - 0.04) < 1e-9); // midway between +15% and -10%
  assert.equal(summary.find((s) => s.verdict === "skip")!.ahead, 1);
  assert.ok(!summary.some((s) => s.days === 90), "nothing is due at 90 days");
  assert.equal(rows.length, 4);
});

test("it is too early to judge until 50 reports are 90 days old", () => {
  const many = (n: number, date: string) => Array.from({ length: n }, (_, i) => report({ symbol: `S${i}`, date }));
  const at = (reports: TrackReport[], today: string) => { const { old, enough, nextDue } = trackRecord(reports, new Map(), null, today); return [old, enough, nextDue]; };
  assert.deepEqual(at([], "2026-02-01"), [0, false, null]);
  assert.deepEqual(at(many(50, "2026-01-01"), "2026-04-01"), [0, false, "2026-04-01"]); // the 90th day is not over
  assert.deepEqual(at(many(50, "2026-01-01"), "2026-04-02"), [50, true, "2026-06-30"]);
  assert.deepEqual(at(many(49, "2026-01-01"), "2026-04-02").slice(0, 2), [49, false]);
});

test("newest reports come first, and the day is the Indian one", () => {
  const { rows } = trackRecord([report({ symbol: "OLD" }), report({ symbol: "NEW", date: "2026-01-20" })], new Map(), null, "2026-01-21");
  assert.deepEqual(rows.map((r) => r.symbol), ["NEW", "OLD"]);
  assert.equal(indiaDay(new Date("2026-12-24T20:00:00Z")), "2026-12-25");
});
