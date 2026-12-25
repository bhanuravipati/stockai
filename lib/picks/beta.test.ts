import assert from "node:assert/strict";
import { test } from "node:test";
import { betaAgainst, type Close } from "./beta";

/** One close a week, on Fridays from 5 Jan 2024. `moves` are weekly returns. */
function weekly(moves: number[], start = 100): Close[] {
  let close = start;
  return [0, ...moves].map((move, i) => {
    close *= 1 + move;
    return { date: new Date(Date.UTC(2024, 0, 5 + 7 * i)).toISOString().slice(0, 10), close };
  });
}
const moves = (n: number) => Array.from({ length: n }, (_, i) => [0.01, -0.02, 0.03, 0.005][i % 4]);

test("a stock that moves twice the index has a volatility of 2, and the index itself 1", () => {
  const index = moves(60);
  assert.ok(Math.abs(betaAgainst(weekly(index.map((m) => 2 * m)), weekly(index))! - 2) < 1e-9);
  assert.ok(Math.abs(betaAgainst(weekly(index), weekly(index))! - 1) < 1e-9);
});

test("52 weekly moves are enough and 51 are not", () => {
  assert.notEqual(betaAgainst(weekly(moves(52)), weekly(moves(52))), null);
  assert.equal(betaAgainst(weekly(moves(51)), weekly(moves(51))), null);
});

test("a missing week is left out, never joined into one long move", () => {
  const index = weekly(moves(60));
  const stock = weekly(moves(60).map((m) => 2 * m)).filter((_, i) => i !== 30);
  assert.ok(Math.abs(betaAgainst(stock, index)! - 2) < 1e-9);
  // 53 moves less the two that touch the gap
  assert.equal(betaAgainst(weekly(moves(53)).filter((_, i) => i !== 20), weekly(moves(53))), null);
});

test("only the last two years count", () => {
  const index = moves(160);
  const stock = index.map((m, i) => (i < 56 ? -5 * m : 2 * m));
  assert.ok(Math.abs(betaAgainst(weekly(stock), weekly(index))! - 2) < 1e-9);
});

test("each week ends on a day both traded, so a holiday on one side does not matter", () => {
  const index = weekly(moves(60));
  const thursday = (date: string) => new Date(Date.parse(date) - 86_400_000).toISOString().slice(0, 10);
  const both = index.map((p) => ({ ...p, date: thursday(p.date) }));
  // The index has an extra, wild Friday that the stock did not trade on.
  const wild = both.flatMap((p, i) => (i === 10 ? [p, { date: index[i].date, close: p.close * 3 }] : [p]));
  assert.ok(Math.abs(betaAgainst(both, wild)! - 1) < 1e-9);
});

test("nothing to compare with gives null", () => {
  assert.equal(betaAgainst([], weekly(moves(60))), null);
  assert.equal(betaAgainst(weekly(moves(60)), weekly(moves(60).map(() => 0))), null);
});
