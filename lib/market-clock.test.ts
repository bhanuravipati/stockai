import assert from "node:assert/strict";
import { test } from "node:test";
import { closeMissed, lastClose, quotesDue, tradingDay } from "./market-clock";

const at = (s: string) => Date.parse(`${s}+05:30`);

test("the last close is today's after 4 pm, and the day before's until then", () => {
  assert.equal(lastClose(at("2026-12-30T16:00:00")), at("2026-12-30T16:00:00"));
  assert.equal(lastClose(at("2026-12-30T15:59:00")), at("2026-12-29T16:00:00"));
  assert.equal(lastClose(at("2026-12-30T00:10:00")), at("2026-12-29T16:00:00"));
});

test("a weekend and Monday morning look back to Friday", () => {
  for (const now of ["2027-01-02T12:00:00", "2027-01-03T23:00:00", "2027-01-04T09:00:00"]) assert.equal(lastClose(at(now)), at("2027-01-01T16:00:00"));
});

test("figures saved after the close stay good until the next one", () => {
  const friday = new Date(at("2027-01-01T16:05:00"));
  assert.equal(closeMissed(friday, at("2027-01-04T15:00:00")), false);
  assert.equal(closeMissed(friday, at("2027-01-04T16:01:00")), true);
  assert.equal(closeMissed(friday, at("2027-01-04T16:01:00"), 3 * 3600_000), false);
  assert.equal(closeMissed(null, at("2027-01-04T10:00:00")), true);
});

test("prices are due every 15 minutes, only while the market is open", () => {
  const saved = new Date(at("2026-12-30T10:00:00"));
  assert.equal(quotesDue(saved, at("2026-12-30T10:14:00")), false);
  assert.equal(quotesDue(saved, at("2026-12-30T10:15:00")), true);
  assert.equal(quotesDue(saved, at("2026-12-30T16:00:00")), false);
  assert.equal(quotesDue(saved, at("2026-12-31T09:14:00")), false);
  assert.equal(quotesDue(null, at("2027-01-02T11:00:00")), false);
});

test("figures belong to the day Yahoo last saw trading, and are final after its close", () => {
  const friday = [new Date(at("2026-12-31T15:29:00")), new Date(at("2027-01-01T15:30:00"))];
  assert.deepEqual(tradingDay(friday, at("2027-01-01T16:05:00")), { day: "2027-01-01", settled: true });
  // Read on Sunday, or on a holiday when nothing traded: still Friday's.
  assert.deepEqual(tradingDay(friday, at("2027-01-03T12:00:00")), { day: "2027-01-01", settled: true });
  assert.deepEqual(tradingDay([...friday, new Date(at("2027-01-04T10:05:00"))], at("2027-01-04T10:20:00")), { day: "2027-01-04", settled: false });
});

test("no market time, or only one from the future, gives no day", () => {
  assert.equal(tradingDay([], at("2027-01-01T16:05:00")), null);
  assert.equal(tradingDay([new Date(at("2027-01-09T10:00:00"))], at("2027-01-01T16:05:00")), null);
});
