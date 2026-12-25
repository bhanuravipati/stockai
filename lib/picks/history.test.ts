import assert from "node:assert/strict";
import { test } from "node:test";
import { longestHistory, longestListing } from "./history";

const bars = (n: number) => Array.from({ length: n }, (_, i) => i);
/** A fake source: how many bars each ticker has, and which tickers were asked for. */
function source(sizes: Record<string, number>) {
  const asked: string[] = [];
  return { asked, fetch: async (ticker: string) => (asked.push(ticker), bars(sizes[ticker] ?? 0)) };
}

test("a BSE-listed row uses the NSE history when that is long enough", async () => {
  const s = source({ "A.NS": 1400, "A.BO": 26 });
  assert.equal((await longestHistory("A.BO", s.fetch)).length, 1400);
  assert.deepEqual(s.asked, ["A.NS"]);
});

test("a company only on BSE keeps its BSE history", async () => {
  const s = source({ "B.BO": 900 });
  assert.equal((await longestHistory("B.BO", s.fetch)).length, 900);
});

test("a short NSE history does not replace a longer BSE one", async () => {
  const s = source({ "C.NS": 50, "C.BO": 120 });
  assert.equal((await longestHistory("C.BO", s.fetch)).length, 120);
});

test("an NSE ticker is asked once", async () => {
  const s = source({ "D.NS": 30 });
  assert.equal((await longestHistory("D.NS", s.fetch)).length, 30);
  assert.deepEqual(s.asked, ["D.NS"]);
});

test("the listing with the history is the one to read figures from too", async () => {
  const s = source({ "A.NS": 1400, "A.BO": 26, "B.BO": 900 });
  assert.equal((await longestListing("A.BO", s.fetch)).exchange, "NSE");
  assert.equal((await longestListing("B.BO", s.fetch)).exchange, "BSE");
  assert.equal((await longestListing("A.NS", s.fetch)).exchange, "NSE");
});
