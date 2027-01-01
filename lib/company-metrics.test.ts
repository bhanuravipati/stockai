import assert from "node:assert/strict";
import { test } from "node:test";
import { indexGrowth, isLender, magicRanks, MADE, placesAmongAll, priceMetrics, readAgain, workedOut, yearlyMetrics, type YearRow } from "./company-metrics";
import { formatPeerValue, getPeerColumn, PEER_COLUMN_GROUPS, PEER_COLUMNS, SCREEN_COLUMNS, toChartValue } from "./peer-columns";
import { compileScreen, evaluateRow } from "./screener";

const now = Date.parse("2026-12-30");
const row = (year: number, more: Partial<YearRow> = {}): YearRow => ({
  date: `${year}-03-31`, operatingRevenue: 1000, costOfRevenue: 600, grossProfit: 400, EBIT: 200, interestExpense: 20, netIncome: 100, taxRateForCalcs: 0.25,
  totalAssets: 1000, currentAssets: 400, currentLiabilities: 200, workingCapital: 200, stockholdersEquity: 500, investedCapital: 600, retainedEarnings: 300,
  totalLiabilitiesNetMinorityInterest: 500, longTermDebt: 100, inventory: 60, accountsReceivable: 100, accountsPayable: 30, ordinarySharesNumber: 10,
  operatingCashFlow: 150, capitalExpenditure: -50, freeCashFlow: 100, ...more,
});
const read = (rows: YearRow[], more: object = {}) => yearlyMetrics(rows, { lender: false, rate: 1, now, ...more });
const near = (got: number | undefined, want: number) => assert.ok(got !== undefined && Math.abs(got - want) < 1e-6, `${got} is not ${want}`);

test("a year's ratios, by hand", () => {
  const m = read([row(2026)]);
  near(m.roce, 200 / 800);
  near(m.roic, 150 / 600);
  near(m.interestCover, 10);
  near(m.debtorDays, 36.5);
  near(m.inventoryDays, 36.5);
  near(m.payableDays, 18.25);
  near(m.cashCycle, 54.75);
  near(m.cashToProfit, 1.5);
  near(m.capex, 50);
  near(m.fcfMargin, 0.1);
  near(m.altmanBase, 0.24 + 0.42 + 0.66 + 1);
  assert.equal(m.salesGrowth1y, undefined);
  assert.equal(m.piotroski, undefined);
});

test("growth is over whole years, and none is made up from a loss or a missing year", () => {
  const rows = [row(2023, { netIncome: 50, operatingRevenue: 512 }), row(2024), row(2025, { netIncome: 80, operatingRevenue: 800 }), row(2026)];
  const m = read([{ date: "2022-03-31" }, ...rows].reverse());
  near(m.salesGrowth3y, 0.25);
  near(m.salesGrowth1y, 0.25);
  near(m.profitGrowth3y, 2 ** (1 / 3) - 1);
  assert.equal(m.profitableYears, 4);
  const loss = read([row(2023, { netIncome: -5 }), ...rows.slice(1)]);
  assert.equal(loss.profitGrowth3y, undefined);
  assert.equal(loss.profitableYears, 3);
  assert.equal(read([row(2024), row(2025), row(2026)]).salesGrowth3y, undefined);
  assert.deepEqual(read([row(2022), row(2023)]), {}, "statements from years ago are not today's figures");
});

test("a share issue is seen, and growth in earnings a share is not growth in profit", () => {
  const m = read([row(2023, { netIncome: 50, ordinarySharesNumber: 5 }), row(2024), row(2025), row(2026)]);
  near(m.epsGrowth3y, 0);
  near(m.shareGrowth3y, 2 ** (1 / 3) - 1);
});

test("Piotroski: nine for a company better in every way, and no score with a gap", () => {
  const before = row(2025, { netIncome: 80, currentAssets: 300, longTermDebt: 200, grossProfit: 350, operatingRevenue: 950 });
  assert.equal(read([before, row(2026)]).piotroski, 9);
  assert.equal(read([before, row(2026, { netIncome: -10, operatingCashFlow: -20, freeCashFlow: undefined })]).piotroski, 5);
  assert.equal(read([before, row(2026, { grossProfit: undefined })]).piotroski, undefined);
});

test("next to no capital gives no ROCE, rather than one of thousands of percent", () => {
  const m = read([row(2023, { totalAssets: 200.001 }), row(2024), row(2025), row(2026)]);
  assert.equal(m.roceChange3y, undefined);
  near(m.roce, 0.25);
});

test("money is turned into rupees, ratios are not; with no rate the money is left out", () => {
  const m = read([row(2026)], { rate: 90 });
  assert.equal(m.freeCashFlow, 9000);
  near(m.roce, 0.25);
  assert.equal(read([row(2026)], { rate: null }).freeCashFlow, undefined);
});

test("lenders get growth and size only; a stock exchange is not a lender", () => {
  const m = read([row(2023), row(2024), row(2025), row(2026)], { lender: true });
  assert.ok(m.roe3y !== undefined && m.salesGrowth3y !== undefined && m.netWorth !== undefined);
  for (const key of ["roce", "interestCover", "cashCycle", "piotroski", "altmanBase"] as const) assert.equal(m[key], undefined, key);
  assert.deepEqual([isLender("Financial Services", "Banks - Regional"), isLender("Financial Services", "Financial Data & Stock Exchanges"), isLender("Technology", null)], [true, false, false]);
});

test("figures that follow the price", () => {
  const base = { symbol: "A", name: "A", price: 120, marketCap: 1000, peRatio: 20, trailingEps: 10, bookValue: 40, totalDebt: 300, totalCash: 100, ebitda: 100, freeCashFlow: 50, operatingCashFlow: -10, avg50: 100, avg200: 80, fiftyTwoWeekHigh: 150, targetPrice: 150, totalLiabilities: 500, altmanBase: 2 };
  const m = workedOut({ ...base });
  near(m.earningsYield, 0.05);
  near(m.fcfYield, 0.05);
  near(m.netDebtToEbitda, 2);
  near(m.aboveAvg50, 0.2);
  near(m.fromHigh, -0.2);
  near(m.targetUpside, 0.25);
  near(m.altmanZ, 3.2);
  near(m.grahamNumber, Math.sqrt(9000));
  assert.equal(m.priceToCashFlow, undefined, "cash going out has no price");
  assert.ok(!("altmanBase" in m));
  const bank = workedOut({ ...base, sector: "Financial Services", industry: "Banks - Regional" });
  assert.deepEqual([bank.netDebt, bank.fcfYield, bank.altmanZ], [undefined, undefined, undefined]);
});

test("a split Yahoo forgot is not a fall of 86%", () => {
  const m = workedOut({ symbol: "A", name: "A", price: 51.8, fiftyTwoWeekHigh: 370, fiftyTwoWeekLow: 45, return1y: -0.86, avg200: 300 });
  assert.deepEqual([m.fromHigh, m.return1y, m.aboveAvg200, m.price], [undefined, undefined, undefined, 51.8]);
});

test("three years together: rising sales, debt, returns on what was added, and cash behind the profit", () => {
  const rows = [
    row(2023, { operatingRevenue: 700, EBIT: 100, totalAssets: 700, totalDebt: 300, stockholdersEquity: 300 }),
    row(2024, { operatingRevenue: 900, operatingCashFlow: 30, freeCashFlow: -20 }), row(2025, { operatingRevenue: 800 }),
    row(2026, { totalDebt: 100, operatingIncome: 160, pretaxIncome: 180 }),
  ];
  const m = read(rows, { rate: 2 });
  assert.equal(m.risingSalesYears, 1, "2025 fell, so only 2026 counts");
  assert.equal(read([row(2023, { operatingRevenue: 1 }), row(2024, { operatingRevenue: 2 }), row(2025, { operatingRevenue: 3 }), row(2026)]).risingSalesYears, 3);
  near(m.debtToEquityChange3y, 0.2 - 1);
  near(m.ebitGrowth3y, 2 ** (1 / 3) - 1);
  near(m.roceChange3y, 0.25 - 0.2);
  near(m.returnOnNewCapital, 100 / 300);
  near(m.cashToProfit3y, 330 / 300);
  near(m.fcf3y, 120);
  near(m.accruals, -0.05);
  near(m.otherIncomeShare, 40 / 180);
  assert.equal(read([row(2023), row(2024), row(2025), row(2026)]).returnOnNewCapital, undefined, "no new capital, no return on it");
});

/** Months as Yahoo dates them for India: the evening before the 1st, in UTC. */
const months = (price: (i: number) => number) =>
  Array.from({ length: 73 }, (_, i) => ({ date: new Date(Date.UTC(2020, 11 + i, 0)).toISOString().slice(0, 10), close: price(i) }));

test("past prices: the right month, the worst fall, and the usual P/E", () => {
  // Month 0 is December 2020, 12 is December 2021 (five years ago), 36 is December 2023 (three years ago).
  const bars = months((i) => (i === 12 ? 64 : i === 36 ? 100 : i === 40 ? 50 : 80));
  const m = priceMetrics(bars, [row(2023), row(2024), row(2025), row(2026)], { rate: 1, now });
  assert.deepEqual([m.price3y, m.price5y, m.biggestFall5y, m.pastPe], [100, 64, -0.5, 8]);
  near(indexGrowth(bars, 3, now) ?? undefined, 0.8 ** (1 / 3) - 1);
  assert.deepEqual(priceMetrics(months((i) => (i < 50 ? 500 : 100)), [], { rate: 1, now }), {}, "a missed split spoils the lot");
  assert.deepEqual(priceMetrics(bars.slice(30), [], { rate: 1, now }), { price3y: 100 }, "listed four years ago");
});

test("what follows from today's price and the past", () => {
  const m = workedOut({ symbol: "A", name: "A", price: 200, peRatio: 20, price3y: 100, price5y: 100, nifty3y: 0.1, pastPe: 25, fcf3y: 50, marketCap: 1000, shareGrowth3y: 0.1, epsGrowth3y: 0.2, salesGrowth1y: 0.3, salesGrowth3y: 0.2, roe: 0.2, payoutRatio: 0.25, readAt: 1, readPrice: 1 });
  const a = 2 ** (1 / 3) - 1;
  near(m.priceGrowth3y, a);
  near(m.priceGrowth5y, 2 ** 0.2 - 1);
  near(m.marketCapGrowth3y, (1 + a) * 1.1 - 1);
  near(m.beatNifty3y, a - 0.1);
  near(m.peVsPast, -0.2);
  near(m.priceAheadOfEps3y, a - 0.2);
  near(m.salesSpeedUp, 0.1);
  near(m.pegReal, 1);
  near(m.sustainableGrowth, 0.15);
  near(m.fcfYield3y, 0.05);
  for (const part of ["price3y", "nifty3y", "pastPe", "fcf3y", "readAt", "readPrice"]) assert.ok(!(part in m), part);
});

test("the past is read again after a week, or after a move that may be a split", () => {
  const saved = { history: [], readAt: now, readPrice: 100, made: MADE };
  const day = 86_400_000;
  assert.deepEqual([readAgain(null, 100, now), readAgain(saved, 110, now + day), readAgain(saved, 100, now + 8 * day), readAgain(saved, 50, now + day)], [true, false, true, true]);
});

test("the magic formula puts good and cheap together first, without banks", () => {
  const one = (symbol: string, roce: number, ebit: number, sector = "Technology") => ({ symbol, sector, roce, ebit, enterpriseValue: 100 });
  const ranks = magicRanks([one("DEAR", 0.5, 1), one("BOTH", 0.4, 20), one("POOR", 0.05, 15), one("LOSS", 0.5, -5), one("BANK", 0.9, 90, "Financial Services"), { ...one("SOLD", 0.9, 90), otherIncomeShare: 0.9 }]);
  assert.deepEqual([ranks.get("BOTH"), ranks.has("LOSS"), ranks.has("BANK"), ranks.has("SOLD"), ranks.size], [1, false, false, false, 3]);
});

test("every metric can be written in a screen by its label, and stands in a group people can open", () => {
  for (const column of SCREEN_COLUMNS) {
    const compiled = compileScreen(`Market Cap > 0 AND ${column.label} > 1`);
    assert.ok(compiled.ok, column.label);
    assert.ok(compiled.plan.metricKeys.includes(column.key), column.label);
  }
  assert.equal(new Set(SCREEN_COLUMNS.map((c) => c.key)).size, SCREEN_COLUMNS.length);
  assert.ok(PEER_COLUMNS.every((c) => PEER_COLUMN_GROUPS.includes(c.group)));
  for (const { label, about } of SCREEN_COLUMNS) assert.ok(about.length > 10 && !about.endsWith("."), label);
});

test("Debt / Equity is in times: Yahoo's 45 is 0.45", () => {
  const column = getPeerColumn("debtToEquity")!;
  assert.equal(formatPeerValue(column, 45), "0.45");
  assert.equal(toChartValue(column, 45), 0.45);
  const plan = compileScreen("Debt / Equity < 1");
  assert.ok(plan.ok);
  const matches = (debtToEquity?: number) => evaluateRow(plan.plan.rowAst, { symbol: "A", name: "A", debtToEquity });
  assert.deepEqual([matches(45), matches(150), matches()], [true, false, false]);
});

test("plants, debt, and the worst of four years", () => {
  const rows = [
    row(2023, { netPPE: 200, totalDebt: 300, operatingRevenue: 800, EBIT: 80, cashDividendsPaid: -10 }), row(2024, { netPPE: 250, operatingRevenue: 880 }),
    row(2025, { netPPE: 320, totalDebt: 100, operatingRevenue: 900, grossProfit: 315 }),
    row(2026, { netPPE: 400, totalDebt: 100, constructionInProgress: 100, reconciledDepreciation: 25, cashDividendsPaid: -80, taxProvision: 30, pretaxIncome: 120, tangibleBookValue: 450, cashCashEquivalentsAndShortTermInvestments: 50, investmentinFinancialAssets: 20, currentAssets: 700 }),
  ];
  const m = read(rows, { rate: 2 });
  assert.deepEqual([m.netBlock, m.capitalWork, m.liquidAssets, m.debtChange3y, m.debtChange1y, m.tangibleBook, m.eps3y], [800, 200, 140, -400, 0, 900, 20]);
  near(m.netBlockGrowth1y, 0.25);
  near(m.netBlockGrowth3y, 2 ** (1 / 3) - 1);
  near(m.capitalWorkToNetBlock, 0.25);
  near(m.capexToDepreciation, 2);
  near(m.costOfDebt, 0.2);
  near(m.ncavPerShare, 40);
  near(m.lowestMargin4y, 0.1);
  near(m.lowestRoce4y, 0.1);
  near(m.lowestSalesGrowth3y, 900 / 880 - 1);
  near(m.grossMarginChange1y, 0.05);
  near(m.marginChange3y, 0.1);
  near(m.dividendGrowth3y, 1);
  near(m.dividendToFcf, 0.8);
  near(m.taxRate, 0.25);
  near(m.workingCapitalDays, 0.13 * 365);
  near(m.ruleOf40, 1000 / 900 - 1 + 0.1);
  assert.equal(m.positiveFcfYears, 4);
  assert.equal(read(rows.slice(1)).lowestRoce4y, undefined, "three years are not four");
});

test("Beneish: a company that did not change scores the sum of his weights, less cash behind the profit", () => {
  const same = { netPPE: 400, reconciledDepreciation: 40, sellingGeneralAndAdministration: 50 };
  near(read([row(2025, same), row(2026, same)]).beneish, -4.84 + 0.92 + 0.528 + 0.404 + 0.892 + 0.115 - 0.172 - 0.327 + 4.679 * -0.05);
  assert.equal(read([row(2026, same)]).beneish, undefined);
});

test("beside everyone else: the industry's middle P/E, sales share, and strength from 1 to 99", () => {
  const pes = [10, 20, 30, 40, -5, 60];
  const rows = pes.map((peRatio, i) => ({ symbol: `S${i}`, name: "", industry: "Steel", peRatio, revenue: 100, strength: i / 10 }));
  const places = placesAmongAll([...rows, { symbol: "ONE", name: "", industry: "Zinc", peRatio: 9, revenue: 5 }]);
  assert.equal(places.get("S0")!.industryPe, 30);
  near(places.get("S0")!.industrySalesShare, 1 / 6);
  assert.deepEqual([places.get("S0")!.relativeStrength, places.get("S5")!.relativeStrength], [1, 99]);
  assert.deepEqual([places.get("ONE")!.industryPe, places.get("ONE")!.relativeStrength], [undefined, undefined]);
  near(workedOut({ ...rows[0], industryPe: 30 }).peVsIndustry, 10 / 30 - 1);
});

test("a metric added later is read at the next refresh, not a week on", () => {
  assert.equal(readAgain({ readAt: now, made: MADE, history: [] }, 100, now), false);
  assert.equal(readAgain({ readAt: now }, 100, now), true);
});
