import assert from "node:assert/strict";
import { test } from "node:test";
import { againstNifty, calendarYears, closeOn, fiscalYears, fundamentalItems, peerItems, yearlyGrowth, type PriceBar } from "./figures";
import type { Figures, PeerRow } from "./types";

const near = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const by = <T extends { id: string }>(items: T[], id: string) => items.find((i) => i.id === id)!;
const none: Figures = { fiscal: [], calendar: [], againstNifty: [], peers: [] };

test("a price is only used close to the day asked for", () => {
  const bars = [{ date: "2025-12-30", close: 10 }];
  assert.equal(closeOn(bars, "2025-12-31"), 10);
  assert.equal(closeOn(bars, "2026-03-31"), null);
  assert.equal(closeOn(bars, "2025-12-29"), null);
});

test("growth needs two profits, and counts skipped years", () => {
  near(yearlyGrowth([100, null, 121]), 0.1);
  assert.equal(yearlyGrowth([-5, 100]), null);
  assert.equal(yearlyGrowth([100]), null);
});

test("yearly figures work out ROE, ROCE and EPS on today's shares", () => {
  const rows = fiscalYears(
    [{ date: "2022-03-31" }, { date: "2026-03-31", revenue: 1000, netIncome: 100, ebit: 150 }],
    [{ date: "2026-03-31", totalAssets: 900, currentLiabilities: 300, stockholdersEquity: 500 }],
    { shares: 50, rate: 1, financial: false }
  );
  assert.deepEqual(rows, [{ year: "FY26", sales: 1000, profit: 100, eps: 2, roe: 0.2, roce: 0.25 }]);
});

test("without an exchange rate, foreign money is left out but ratios stay", () => {
  const [row] = fiscalYears([{ date: "2026-03-31", revenue: 10, netIncome: 1 }], [{ date: "2026-03-31", stockholdersEquity: 4 }], { shares: 5, rate: null, financial: false });
  assert.equal(row.sales, null);
  assert.equal(row.eps, null);
  assert.equal(row.roe, 0.25);
});

const stock: PriceBar[] = [
  { date: "2023-12-29", close: 50, volume: 10 }, { date: "2024-12-31", close: 100, volume: 20 }, { date: "2025-06-30", close: 100, volume: 30 },
  { date: "2025-12-18", close: 110, volume: 40 }, { date: "2025-12-31", close: 120, volume: 50 }, { date: "2026-12-18", close: 132, volume: 60 },
];
const nifty: PriceBar[] = stock.map((b) => ({ date: b.date, close: 100 })).concat({ date: "2026-12-21", close: 500 });

test("calendar years give market cap, average volume and both returns", () => {
  const rows = calendarYears(stock, nifty, 2);
  const y25 = rows.find((r) => r.year === "2025")!;
  assert.equal(y25.marketCap, 240);
  assert.equal(y25.volume, 40);
  near(y25.stock, 0.2);
  assert.equal(y25.nifty, 0);
  assert.equal(rows.at(-1)!.partial, true);
  near(rows.at(-1)!.stock, 0.1);
  assert.equal(rows[0].stock, null);
});

test("the Nifty is measured to the share's last day, not its own", () => {
  const [oneYear] = againstNifty(stock, nifty);
  assert.equal(oneYear.years, 1);
  assert.equal(oneYear.nifty, 0);
});

test("a lender is not scored on debt or ROCE", () => {
  const items = fundamentalItems({ sector: "Financial Services", roe: 0.16, debtToEquity: 700 }, none);
  assert.equal(by(items, "debt").notApplicable, true);
  assert.equal(by(items, "roce").notApplicable, true);
  assert.equal(by(items, "roe").score, 1);
});

test("a latest-year loss scores lowest; low debt scores highest", () => {
  const year = (year: string, eps: number) => ({ year, sales: 100, profit: eps, eps, roe: null, roce: null });
  const items = fundamentalItems({ debtToEquity: 10 }, { ...none, fiscal: [year("FY25", 5), year("FY26", -1)] });
  assert.equal(by(items, "eps_growth").score, -2);
  assert.equal(by(items, "sales_growth").score, -1);
  assert.equal(by(items, "debt").score, 2);
  assert.equal(by(items, "quarter_profit").score, null);
});

test("peer strength is the share of competitors beaten", () => {
  const row = (symbol: string, roe: number | null, isCurrent = false): PeerRow => ({ symbol, name: symbol, isCurrent, roe, roce: null, salesGrowth: null, epsGrowth: null, expectedEps: null, shareReturn: null });
  const items = peerItems([row("ME", 0.2, true), row("A", 0.1), row("B", 0.15), row("C", 0.3), row("D", null)]);
  assert.equal(by(items, "peer_roe").score, 1);
  assert.match(by(items, "peer_roe").text, /better than 2 of 3/);
  assert.equal(by(items, "peer_roce").score, null);
});
