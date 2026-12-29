import assert from "node:assert/strict";
import { test } from "node:test";
import type { PeerFetchResult } from "@/lib/yfinance";
import { peerViews } from "./peers";
import { rankUniverse } from "./rank";

const row = (symbol: string, over: Partial<PeerFetchResult> = {}): PeerFetchResult => ({
  symbol, name: symbol, sector: "Industrials", industry: "Pumps", price: 100, marketCap: 1000, enterpriseValue: 1200,
  forwardPE: 20, peRatio: 25, evToEbitda: 12, priceToBook: 3, roe: 0.15, operatingMargin: 0.1, revenueGrowth: 0.1, earningsGrowth: 0.1, debtToEquity: 10, netIncome: 40, ...over,
});
const four = ["A", "B", "C", "D"].map((s) => row(s, { forwardPE: 30, evToEbitda: 18 }));

test("the price at which it would match the others, from two measures", () => {
  const loser = row("E", { forwardPE: 30, evToEbitda: 18, netIncome: -1 });
  const { industry, leaders } = peerViews("X", [row("X"), loser, ...four]);
  // P/E: 100 × 30/20 = 150. EV/EBITDA: (1200 × 18/12 − 200 debt) / 1000 × 100 = 160. Middle 155.
  assert.equal(industry?.price, 155);
  assert.equal(leaders?.price, 155);
  assert.match(industry!.basis, /20\.0.*30\.0/);
});

test("the same companies are not counted as two ways of looking", () => {
  const { industry, leaders, top } = peerViews("X", [row("X"), ...four]);
  assert.equal(industry?.price, 155);
  assert.equal(leaders, null);
  assert.equal(top.length, 4);
});

test("it counts only the companies it could compare with", () => {
  const blank = ["E", "F", "G"].map((s) => row(s, { forwardPE: undefined, peRatio: undefined, evToEbitda: undefined }));
  assert.match(peerViews("X", [row("X"), ...four, ...blank]).industry!.basis, /the 4 others/);
});

test("top companies: five at most, never itself, and being cheap earns no place", () => {
  const good = ["A", "B", "C", "D", "E"].map((s) => row(s, { roe: 0.3, operatingMargin: 0.3 }));
  const cheap = row("CHEAP", { roe: 0.01, operatingMargin: 0.01, revenueGrowth: 0, earningsGrowth: 0, peRatio: 2, priceToBook: 0.2 });
  const { top } = peerViews("X", [row("X", { roe: 0.5 }), cheap, ...good]);
  assert.deepEqual(top.map((t) => t.symbol).sort(), ["A", "B", "C", "D", "E"]);
});

test("the usual ranking has not changed", () => {
  const rows = [row("X"), ...four];
  assert.deepEqual(rankUniverse(rows), rankUniverse(rows, { quality: 35, growth: 25, value: 25, safety: 15 }));
});

test("too few others: no top companies, and the industry falls back to its sector", () => {
  const others = ["P", "Q", "R"].map((s) => row(s, { industry: "Fans", forwardPE: 40, evToEbitda: undefined }));
  const { industry, leaders, top } = peerViews("X", [row("X"), row("A"), row("B"), ...others]);
  assert.equal(leaders, null);
  assert.equal(top.length, 2);
  assert.match(industry!.basis, /sector/);
  assert.equal(top[0].gap, null);
});

test("past earnings stand in when nobody forecasts them", () => {
  const { industry } = peerViews("X", [row("X", { forwardPE: undefined, evToEbitda: undefined }), ...four.map((r) => ({ ...r, peRatio: 50 }))]);
  assert.equal(industry?.price, 200);
});

test("losses and heavy debt give no estimate, never a price below zero", () => {
  assert.equal(peerViews("X", [row("X", { forwardPE: -5, peRatio: undefined, evToEbitda: -3 }), ...four]).industry, null);
  const indebted = row("X", { forwardPE: undefined, peRatio: undefined, enterpriseValue: 9000, evToEbitda: 60 });
  assert.equal(peerViews("X", [indebted, ...four]).industry, null);
});

test("a bank is compared on price to book, not EV/EBITDA", () => {
  const bank = (s: string, over = {}) => row(s, { sector: "Financial Services", industry: "Banks", ...over });
  const { industry, top } = peerViews("X", [bank("X", { priceToBook: 2 }), ...["A", "B", "C"].map((s) => bank(s, { forwardPE: 20, priceToBook: 3, evToEbitda: 99 }))]);
  assert.equal(industry?.price, 125); // P/E says 100, P/B says 150
  assert.equal(top[0].evToEbitda, null);
});

test("each top company is compared with the others in the table", () => {
  const rows = [row("X", { forwardPE: 30, evToEbitda: undefined }), ...["A", "B", "C"].map((s, i) => row(s, { forwardPE: [20, 30, 30][i], evToEbitda: undefined }))];
  assert.equal(peerViews("X", rows).top.find((t) => t.symbol === "A")?.gap, 0.5);
});

test("a company missing from the snapshot has nothing to compare", () => {
  assert.deepEqual(peerViews("NOPE", four), { industry: null, leaders: null, top: [] });
});

test("EV/EBITDA comes from its parts, as Yahoo divides rupees by dollars for some companies", () => {
  const infosys = row("X", { forwardPE: undefined, peRatio: undefined, enterpriseValue: 1000, ebitda: 100, evToEbitda: 895 });
  assert.equal(peerViews("X", [infosys, ...four]).industry?.price, 180); // 10 against 18
  assert.equal(peerViews("A", [infosys, ...four]).top.find((t) => t.symbol === "X")?.evToEbitda, 10);
});
