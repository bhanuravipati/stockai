import assert from "node:assert/strict";
import { test } from "node:test";
import type { PeerFetchResult } from "@/lib/yfinance";
import { valuationFacts, type ValuationInput } from "./valuation-facts";

const row = (symbol: string, over: Partial<PeerFetchResult> = {}): PeerFetchResult => ({
  symbol, name: symbol, sector: "Industrials", industry: "Pumps", price: 100, marketCap: 1000, enterpriseValue: 1000, forwardPE: 20, peRatio: 20, evToEbitda: 10, netIncome: 50, roe: 0.1, ...over,
});
const cash = (...values: (number | null)[]) => values.map((c, i) => ({ year: `FY${24 + i}`, cash: c }));
const input = (over: Partial<ValuationInput> = {}): ValuationInput => ({
  symbol: "X", sector: "Industrials", industry: "Pumps", price: 100, pricedAt: new Date("2026-12-25T00:00:00Z"), marketCap: 1000e7, rows: [...["X", "A", "B", "C"].map((s) => row(s)), row("D", { netIncome: -1 })],
  pe: 20, pb: 2, roe: 0.16, debtToEquity: 10, dividendYield: 0.01, pastPe: [22, 24, 26], profitGrowth: { rate: 0.1, years: 3 }, freeCash: cash(40e7, 50e7, 60e7), latestProfit: 50e7, industryPe: 20, fiscal: [], quarter: { sales: null, profit: null },
  analysts: { target: 130, count: 5 }, ...over,
});
const ids = (i: ValuationInput) => valuationFacts(i).views.map((v) => v.id);

test("an ordinary company gets all four viewpoints", () => {
  const facts = valuationFacts(input());
  assert.deepEqual(facts.views.map((v) => v.id), ["industry", "leaders", "past", "business"]);
  assert.equal(facts.views[2].price, 120); // earns 5 a share, usual P/E 24
  assert.ok(facts.cashRange!.low < facts.views[3].price && facts.views[3].price < facts.cashRange!.high);
  assert.match(facts.assumes!, /free cash flow/);
  assert.equal(facts.analystTarget, 130);
});

test("cash flow that is not steady gives no business viewpoint", () => {
  assert.deepEqual(ids(input({ freeCash: cash(40e7, -5e7, 60e7) })), ["industry", "leaders", "past"]);
  assert.deepEqual(ids(input({ freeCash: cash(40e7, null, 60e7) })), ["industry", "leaders", "past"]);
  assert.equal(valuationFacts(input({ freeCash: cash() })).cashRange, null);
});

test("a lender is valued on its book, and its cash flow is left alone", () => {
  const facts = valuationFacts(input({ sector: "Financial Services" }));
  const business = facts.views.find((v) => v.id === "business")!;
  assert.ok(Math.abs(business.price - (50 * 0.1) / 0.07) < 1e-6);
  assert.match(business.basis, /book value/i);
  assert.equal(facts.cashRange, null);
  assert.equal(facts.assumes, null);
});

test("a loss: no own past, and it says what profit today's price needs", () => {
  const facts = valuationFacts(input({ pe: null, latestProfit: -30e7, freeCash: cash(-1, -1, -1), industryPe: 25 }));
  assert.ok(!facts.views.some((v) => v.id === "past" || v.id === "business"));
  assert.equal(facts.assumes, "To be worth today's price at 25.0 times yearly profit, the usual for similar companies, it would need to earn ₹40 Cr a year. It lost ₹30 Cr last year.");
});

test("fewer than three analysts give no target", () => {
  assert.equal(valuationFacts(input({ analysts: { target: 130, count: 2 } })).analystTarget, null);
  assert.equal(valuationFacts(input({ analysts: { target: null, count: 9 } })).analystTarget, null);
});

test("it says why the business itself is not valued", () => {
  const why = (over: Partial<ValuationInput>) => valuationFacts(input(over)).businessNote;
  assert.equal(why({}), null);
  assert.match(why({ freeCash: cash(-16, -1, 180) })!, /was not positive in FY24 and FY25\.$/);
  assert.match(why({ freeCash: cash(5, null, 6) })!, /does not have three straight years/);
  assert.match(why({ sector: "Financial Services", roe: 0.04 })!, /return on equity of 4\.0% is not above the 6\.0%/);
});

test("a depository or broker is not valued on its book or its cash; a lender still is", () => {
  const financial = { sector: "Financial Services" };
  const fees = valuationFacts(input({ ...financial, industry: "Capital Markets" }));
  assert.ok(!fees.views.some((v) => v.id === "business"));
  assert.match(fees.businessNote!, /not a lender or an insurer/);
  assert.ok(ids(input({ ...financial, industry: "Credit Services" })).includes("business"));
});

test("growth that passed through a loss does not lift the cash value", () => {
  const at = (profitGrowth: ValuationInput["profitGrowth"]) => valuationFacts(input({ profitGrowth })).views.find((v) => v.id === "business")!.price;
  assert.equal(at({ rate: 2.1, years: 3, uneven: true }), at(null));
});
