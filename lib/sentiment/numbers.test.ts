import { test } from "node:test";
import assert from "node:assert/strict";
import { inRupees, pastPERatios, profitGrowthYears, scoreNumbers, splitSince, type NumbersInput, yearlyEps } from "./numbers";

const good: NumbersInput = {
  sector: "Technology", price: 120, twoHundredDayAverage: 100,
  peRatio: 14, peerPeRatios: [20, 20, 20], revenueGrowth: 0.25, earningsGrowth: 0.12,
  operatingCashflow: 100, freeCashflow: 70, debtToEquity: 10, recommendationMean: 1.5, analystCount: 10,
  marketCap: 1000, priceToBook: 1.5, roe: 0.22, dividendYield: 0.02, targetMeanPrice: 150, pastPERatios: [16, 18, 20],
};
const scores = (i: NumbersInput) =>
  Object.fromEntries(scoreNumbers(i, "TCS.NS").answers.map((a) => [a.questionId, a.score]));

test("scores each measure", () => {
  assert.deepEqual(scores(good), {
    valuation: 2, revenue_growth: 2, profit_growth: 1, cash_conversion: 2,
    debt_level: 2, price_trend: 2, analyst_view: 2,
    graham_value: 1, lynch_value: 0, buffett_quality: 2, owner_yield: 2, growth_upside: 2, own_history: 2, pb_value: 1,
  });
});

test("financial companies skip debt and cash flow", () => {
  const s = scores({ ...good, sector: "Financial Services", debtToEquity: 900, operatingCashflow: -5 });
  assert.equal(s.debt_level, null);
  assert.equal(s.cash_conversion, null);
});

test("valuation needs a positive P/E and two peers", () => {
  assert.equal(scores({ ...good, peRatio: -3 }).valuation, null);
  assert.equal(scores({ ...good, peRatio: undefined }).valuation, null);
  assert.equal(scores({ ...good, peerPeRatios: [20] }).valuation, null);
});

test("cash burn and thin analyst coverage", () => {
  assert.equal(scores({ ...good, operatingCashflow: -1 }).cash_conversion, -2);
  assert.equal(scores({ ...good, freeCashflow: -1 }).cash_conversion, -1);
  assert.equal(scores({ ...good, analystCount: 2 }).analyst_view, null);
});

test("no data leaves every figures question unanswered", () => {
  const { answers } = scoreNumbers({ peerPeRatios: [] }, "X.NS");
  assert.equal(answers.length, 14);
  assert.ok(answers.every((a) => a.score === null));
});

const reason = (i: NumbersInput, id: string) => scoreNumbers(i, "TCS.NS").answers.find((a) => a.questionId === id)!.reason;

test("Graham: price against the Graham number, which depends on P/E times P/B", () => {
  const g = (peRatio: number, priceToBook: number) => scores({ ...good, peRatio, priceToBook }).graham_value;
  assert.deepEqual([g(10, 1.1), g(15, 1.5), g(20, 2.5), g(30, 4), g(40, 5)], [2, 1, 0, -1, -2]);
  assert.match(reason({ ...good, peRatio: 15, priceToBook: 1.5 }, "graham_value"), /Graham number is ₹[\d,]+ against/);
  assert.match(reason({ ...good, price: 2180 }, "graham_value"), /price of ₹2,180;/);
});

test("Graham does not apply to a loss-maker or negative book value", () => {
  assert.equal(scores({ ...good, peRatio: -5 }).graham_value, null);
  assert.equal(scores({ ...good, priceToBook: -1 }).graham_value, null);
  assert.match(reason({ ...good, peRatio: -5 }, "graham_value"), /does not apply/i);
});

test("Lynch: growth plus dividend yield over P/E, growth capped at 50%", () => {
  const l = (peRatio: number, earningsGrowth: number) => scores({ ...good, peRatio, earningsGrowth }).lynch_value;
  assert.equal(l(14, 0.12), 0);
  assert.equal(l(7, 0.12), 2);
  assert.equal(l(40, 0.9), 0);
  assert.equal(l(14, -0.1), -2);
  assert.equal(scores({ ...good, earningsGrowth: undefined }).lynch_value, null);
  assert.equal(scores({ ...good, peRatio: -3 }).lynch_value, null);
});

test("Buffett quality: return on equity, a step lower with heavy debt", () => {
  const b = (roe: number | undefined, debtToEquity = 10) => scores({ ...good, roe, debtToEquity }).buffett_quality;
  assert.deepEqual([b(0.22), b(0.22, 150), b(0.12), b(0.04), b(undefined)], [2, 1, 0, -2, null]);
});

test("Cash return: free cash flow over market value, against a 7% bond yield", () => {
  const o = (freeCashflow: number | undefined, marketCap: number | undefined = 1000) =>
    scores({ ...good, freeCashflow, marketCap }).owner_yield;
  assert.deepEqual([o(70), o(50), o(30), o(10), o(5), o(-20)], [2, 1, 0, -1, -2, -2]);
  assert.equal(o(undefined), null);
  assert.equal(scores({ ...good, marketCap: undefined }).owner_yield, null);
  assert.equal(scores({ ...good, sector: "Financial Services" }).owner_yield, null);
});

test("Growth investor: price against the analysts' average target", () => {
  const u = (targetMeanPrice: number | undefined, analystCount = 10) => scores({ ...good, targetMeanPrice, analystCount }).growth_upside;
  assert.deepEqual([u(150), u(132), u(120), u(105), u(95)], [2, 1, 0, -1, -2]);
  assert.equal(u(150, 2), null);
  assert.equal(u(undefined), null);
});

test("Own past: P/E against its median over past years", () => {
  const h = (peRatio: number, pastPERatios = [16, 18, 20]) => scores({ ...good, peRatio, pastPERatios }).own_history;
  assert.deepEqual([h(14), h(17), h(19), h(22), h(30)], [2, 1, 0, -1, -2]);
  assert.equal(h(14, [16, 18]), null);
  assert.equal(h(-2), null);
});

test("Price to book against what return on equity justifies", () => {
  const p = (priceToBook: number | undefined, roe: number | undefined = 0.22) => scores({ ...good, priceToBook, roe }).pb_value;
  assert.deepEqual([p(1.1), p(1.5), p(2.0), p(3.0), p(4.0)], [2, 1, 0, -1, -2]);
  assert.equal(p(1.5, -0.05), null);
  assert.equal(p(undefined), null);
});

test("past P/Es use the close on or before each year end and skip losses", () => {
  const eps = [
    { date: "2021-03-31", eps: 5 },
    { date: "2022-03-31", eps: 10 },
    { date: "2023-03-31", eps: -2 },
    { date: "2024-03-31", eps: 20 },
  ];
  const prices = [
    { date: "2022-03-30", close: 200 },
    { date: "2022-04-02", close: 999 },
    { date: "2024-03-28", close: 300 },
  ];
  assert.deepEqual(pastPERatios(eps, prices), [20, 15]);
});

test("past P/Es look at the last five years only", () => {
  const eps = Array.from({ length: 8 }, (_, i) => ({ date: `${2017 + i}-03-31`, eps: 10 }));
  const prices = eps.map((e, i) => ({ date: e.date, close: 100 + i }));
  assert.deepEqual(pastPERatios(eps, prices), [10.3, 10.4, 10.5, 10.6, 10.7]);
});

test("Buffett quality does not mark a lender down for borrowing, which is its business", () => {
  assert.equal(scores({ ...good, sector: "Financial Services", roe: 0.22, debtToEquity: 400 }).buffett_quality, 2);
});

test("cash figures reported in another currency are turned into rupees", () => {
  const usd = { ...good, freeCashflow: 2, operatingCashflow: 3 };
  assert.deepEqual([inRupees(usd, 85).freeCashflow, inRupees(usd, 85).operatingCashflow], [170, 255]);
  assert.equal(inRupees(usd, 1), usd);
});

test("without an exchange rate, cash figures are dropped rather than misread", () => {
  const out = inRupees({ ...good, freeCashflow: 2, operatingCashflow: 3, pastPERatios: [1, 2, 3] }, null);
  assert.deepEqual([out.freeCashflow, out.operatingCashflow, out.pastPERatios], [undefined, undefined, []]);
});

const answerOf = (i: NumbersInput, id: string) => scoreNumbers(i, "TCS.NS").answers.find((a) => a.questionId === id)!;

test("a lens that cannot apply is marked so; a missing figure is just unanswered", () => {
  const loss = { ...good, peRatio: -5 };
  for (const id of ["graham_value", "lynch_value", "own_history"]) assert.equal(answerOf(loss, id).notApplicable, true, id);
  assert.equal(answerOf({ ...good, analystCount: 2 }, "growth_upside").notApplicable, true);
  assert.equal(answerOf({ ...good, pastPERatios: [10] }, "own_history").notApplicable, true);
  assert.equal(answerOf({ ...good, roe: undefined }, "buffett_quality").notApplicable, undefined);
  assert.equal(answerOf({ ...good, earningsGrowth: undefined }, "lynch_value").notApplicable, undefined);
  assert.equal(answerOf(good, "graham_value").notApplicable, undefined);
});

test("Lynch uses profit growth over several years when there is one, and says so", () => {
  const lynch = { ...good, peRatio: 14, earningsGrowth: 0, dividendYield: 0, profitGrowthYears: { rate: 0.14, years: 4 } };
  assert.equal(scores(lynch).lynch_value, 0);
  assert.match(answerOf(lynch, "lynch_value").reason, /over 4 years/);
  assert.match(answerOf({ ...good, profitGrowthYears: undefined }, "lynch_value").reason, /latest quarter/);
});

test("Lynch shows the real growth when it counts only 50%, and is left out after a loss on the way", () => {
  const fast = answerOf({ ...good, profitGrowthYears: { rate: 0.654, years: 3 } }, "lynch_value");
  assert.match(fast.reason, /^Profit growth of 65\.4% a year over 3 years, counted as 50%, plus a/);
  const uneven = answerOf({ ...good, profitGrowthYears: { rate: 2.12, years: 3, uneven: true } }, "lynch_value");
  assert.deepEqual([uneven.score, uneven.notApplicable], [null, true]);
});

test("profit growth per year from annual profits, oldest to newest", () => {
  assert.deepEqual(profitGrowthYears([{ date: "2022", netIncome: 100 }, { date: "2023", netIncome: 50 }, { date: "2024", netIncome: 121 }]), { rate: 0.1, years: 2 });
  assert.deepEqual(profitGrowthYears([{ date: "2022", netIncome: 100 }, { date: "2023", netIncome: -50 }, { date: "2024", netIncome: 121 }]), { rate: 0.1, years: 2, uneven: true });
  assert.equal(profitGrowthYears([{ date: "2023", netIncome: 100 }]), undefined);
  assert.equal(profitGrowthYears([{ date: "2022", netIncome: -10 }, { date: "2024", netIncome: 121 }]), undefined);
});

test("a past year's earnings per share use that year's own share count", () => {
  const year = (netIncome: number, extra = {}) => ({ date: "2025-03-31", netIncome, ...extra });
  const eps = (row: object, shares: { date: string; sharesOutstanding?: number }[], rate = 1) =>
    yearlyEps([row as { date: string; netIncome?: number }], shares, { sharesNow: 44, rate })[0].eps;
  assert.equal(eps(year(300), [{ date: "2025-03-31", sharesOutstanding: 30 }]), 10);
  assert.equal(eps(year(440), [{ date: "2024-03-31", sharesOutstanding: 30 }]), 10); // no count for that year: today's
  assert.equal(eps(year(300, { dilutedEps: 7 }), [{ date: "2025-03-31", sharesOutstanding: 30 }]), 7);
  assert.equal(eps(year(300), [{ date: "2025-03-31", sharesOutstanding: 30 }], 93), 930);
  assert.equal(eps({ date: "2025-03-31" }, []), undefined);
});

test("a split after the last annual results restates the older share counts, and only when they are still the old ones", () => {
  const five = [{ date: "2026-12-23", numerator: 5, denominator: 1 }];
  const since = (then: number | undefined, now: number | undefined, splits = five) => splitSince({ date: "2026-03-31", shares: then }, now, splits);
  assert.equal(since(29.5, 589.9), 20, "5 for 1 with a 3 for 1 bonus that Yahoo left out");
  assert.equal(since(29.5, 147.5), 5);
  assert.equal(since(147.5, 147.5), 1, "Yahoo has already restated the count");
  assert.equal(since(100, 131, []), 1, "new shares, no split");
  assert.equal(since(29.5, 589.9, [{ date: "2024-06-10", numerator: 5, denominator: 1 }]), 1, "before those results");
  assert.equal(since(100, 720), null, "cannot be told");
  assert.equal(since(undefined, 589.9), null);
  assert.equal(since(29.5, undefined), null);
});
