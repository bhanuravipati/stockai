import { test } from "node:test";
import assert from "node:assert/strict";
import { companyNews, financialStatements, keyRatios, ownership, peerComparison, pricePerformance, type StockDataDeps } from "./tools";

type Row = Record<string, unknown> & { date: string; periodType: "annual" | "quarterly" };

/** 12 quarters: revenue 1000 Cr rising 10 Cr a quarter, operating profit 25%, net profit 20%. */
function quarters(scale = 1e7): Row[] {
  return Array.from({ length: 12 }, (_, i) => {
    const revenue = (1000 + 10 * i) * scale;
    const month = String(((i % 4) + 1) * 3).padStart(2, "0");
    return {
      date: `${2024 + Math.floor(i / 4)}-${month}-28`,
      periodType: "quarterly" as const,
      revenue,
      operatingIncome: revenue * 0.25,
      netIncome: revenue * 0.2,
    };
  });
}

function deps(over: Partial<StockDataDeps> = {}, calls: unknown[][] = []): StockDataDeps {
  const spy =
    <T>(name: string, value: T) =>
    async (...args: unknown[]) => {
      calls.push([name, ...args]);
      return value;
    };
  return {
    getIncomeStatement: spy("income", quarters()),
    getBalanceSheet: spy("balance", [
      { date: "2026-03-31", periodType: "annual", totalAssets: 900e7, stockholdersEquity: 500e7, totalDebt: 100e7, cashAndCashEquivalents: 80e7, accountsReceivable: 120e7, inventory: 30e7 },
    ]),
    getCashFlow: spy("cashflow", [
      { date: "2026-03-31", periodType: "annual", operatingCashFlow: 300e7, capitalExpenditure: -50e7, freeCashFlow: 250e7 },
    ]),
    getFinancialRatios: spy("ratios", {
      peRatio: 20, priceToBook: 4, roe: 0.22, debtToEquity: 150, targetMeanPrice: 140, numberOfAnalystOpinions: 12,
      dividendYield: 0.015, operatingMargin: 0.25, profitMargin: 0.2, financialCurrency: "INR",
    }),
    getFxRateToInr: async (c?: string | null) => (!c || c === "INR" ? 1 : 85),
    getQuote: spy("quote", { price: 120 }),
    getPriceHistory: spy("history", []),
    getPeerComparison: spy("peers", { companies: [] }),
    getCompanyNews: spy("news", []),
    ...over,
  } as unknown as StockDataDeps;
}

const lines = (text: string) => text.split("\n").filter((l) => /^\d{4}-\d{2}-\d{2}/.test(l));

test("quarterly income: newest 8 quarters in ₹ Cr with margins and year-on-year growth", async () => {
  const out = await financialStatements(deps(), { symbol: "TCS", exchange: "NSE", statement: "income", period: "quarterly" });
  assert.equal(out.sources.length, 1);
  assert.equal(out.sources[0].kind, "data");
  assert.match(out.sources[0].title, /^Yahoo Finance: TCS\.NS quarterly income statement$/);
  assert.match(out.sources[0].url, /^https:\/\/finance\.yahoo\.com\/quote\/TCS\.NS\/financials\/#financial_statements-income-quarterly$/);
  assert.equal(lines(out.sources[0].text).length, 8);
  assert.match(out.text, /₹1,110 Cr/);
  assert.match(out.text, /25\.0%/);
  assert.match(out.text, /\+3\.7%/);
});

test("a company reporting in US dollars comes out in rupees", async () => {
  const usd = deps({
    getIncomeStatement: (async () => [{ date: "2026-03-31", periodType: "annual", revenue: 100e6 }]) as StockDataDeps["getIncomeStatement"],
    getFinancialRatios: (async () => ({ financialCurrency: "USD" })) as StockDataDeps["getFinancialRatios"],
  });
  const out = await financialStatements(usd, { symbol: "INFY", exchange: "NSE", statement: "income", period: "annual" });
  assert.match(out.text, /₹850 Cr/);
});

test("no exchange rate: says so and gives no figures", async () => {
  const out = await financialStatements(
    deps({
      getIncomeStatement: (async () => [{ date: "2026-03-31", periodType: "annual", revenue: 100e6 }]) as StockDataDeps["getIncomeStatement"],
      getFinancialRatios: (async () => ({ financialCurrency: "USD" })) as StockDataDeps["getFinancialRatios"],
      getFxRateToInr: async () => null,
    }),
    { symbol: "INFY", exchange: "NSE", statement: "income", period: "annual" }
  );
  assert.deepEqual(out.sources, []);
  assert.match(out.text, /could not be converted to rupees/);
});

test("Yahoo has nothing or throws: a plain no-data answer", async () => {
  const empty = await financialStatements(deps({ getIncomeStatement: (async () => []) as StockDataDeps["getIncomeStatement"] }), {
    symbol: "X", exchange: "NSE", statement: "income", period: "annual",
  });
  assert.deepEqual(empty.sources, []);
  assert.match(empty.text, /No .* data/);
  const thrown = await keyRatios(deps({ getFinancialRatios: (async () => { throw new Error("down"); }) as StockDataDeps["getFinancialRatios"] }), {
    symbol: "X", exchange: "NSE",
  });
  assert.deepEqual(thrown.sources, []);
  assert.match(thrown.text, /No .* data/);
});

test("annual cash flow: operating cash, capex, free cash flow; balance sheet: debt, cash, receivables", async () => {
  const cash = await financialStatements(deps(), { symbol: "TCS", exchange: "NSE", statement: "cash_flow", period: "annual" });
  assert.match(cash.text, /Free cash flow/);
  assert.match(cash.text, /₹250 Cr/);
  assert.match(cash.text, /-₹50 Cr|₹-50 Cr/);
  const balance = await financialStatements(deps(), { symbol: "TCS", exchange: "NSE", statement: "balance", period: "annual" });
  assert.match(balance.text, /Total debt/);
  assert.match(balance.text, /Receivables/);
  assert.match(balance.text, /₹120 Cr/);
});

test("key ratios: P/E, P/B, ROE as %, debt-to-equity as times, analyst target and count", async () => {
  const out = await keyRatios(deps(), { symbol: "TCS", exchange: "NSE" });
  assert.equal(out.sources.length, 1);
  assert.match(out.sources[0].title, /^Yahoo Finance: TCS\.NS key ratios$/);
  assert.match(out.text, /P\/E 20\.0/);
  assert.match(out.text, /ROE 22\.0%/);
  assert.match(out.text, /1\.50x/);
  assert.match(out.text, /₹140/);
  assert.match(out.text, /12 analysts/);
});

test("price performance: returns over 1M, 6M, 1Y, 3Y, 5Y and distance from the 52-week high", async () => {
  const start = new Date("2021-12-01T00:00:00Z").getTime();
  const days = 5 * 365 + 10;
  const bars = Array.from({ length: days }, (_, i) => {
    const close = i < days - 30 ? 100 + 0.1 * i : 100 + 0.1 * (days - 30) - 0.2 * (i - (days - 30));
    return { date: new Date(start + i * 86400000).toISOString().slice(0, 10), open: close, high: close, low: close, close };
  });
  const out = await pricePerformance(deps({ getPriceHistory: (async () => bars) as StockDataDeps["getPriceHistory"] }), {
    symbol: "TCS", exchange: "NSE",
  });
  const last = bars.at(-1)!.close;
  const yearAgo = bars[bars.length - 1 - 365].close;
  const high = Math.max(...bars.slice(-365).map((b) => b.close));
  for (const label of ["1M", "6M", "1Y", "3Y", "5Y"]) assert.match(out.text, new RegExp(`${label}: [+-]\\d`));
  assert.match(out.text, new RegExp(`1Y: \\+${((last / yearAgo - 1) * 100).toFixed(1)}%`));
  assert.match(out.text, new RegExp(`${((last / high - 1) * 100).toFixed(1)}% from the 52-week high`));
});

test("the exchange is passed through for a BSE company", async () => {
  const calls: unknown[][] = [];
  const out = await keyRatios(deps({}, calls), { symbol: "500325", exchange: "BSE" });
  assert.ok(calls.some(([name, , exchange]) => name === "ratios" && exchange === "BSE"));
  assert.match(out.sources[0].title, /500325\.BO/);
});

test("peers: one data source, the subject company marked, formatted with formatPeerValue", async () => {
  const companies = [
    { symbol: "TCS.NS", name: "TCS", isCurrent: true, marketCap: 9_50_000e7, peRatio: 18.6, priceToBook: 8, roe: 0.456, netMargin: 0.19, revenueGrowth: 0.05, debtToEquity: 9 },
    { symbol: "INFY.NS", name: "Infosys", peRatio: 16, roe: 0.3 },
    { symbol: "WIPRO.NS", name: "Wipro", peRatio: 19 },
  ];
  const out = await peerComparison(deps({ getPeerComparison: (async () => ({ companies })) as StockDataDeps["getPeerComparison"] }), {
    symbol: "TCS", exchange: "NSE",
  });
  assert.equal(out.sources.length, 1);
  assert.equal(out.sources[0].kind, "data");
  assert.match(out.text, /P\/E/);
  assert.match(out.text, /ROE/);
  assert.match(out.text, /^TCS .*\(this company\)/m);
  assert.match(out.text, /Debt \/ Equity is a percent/);
  assert.match(out.text, /45\.6/);
  assert.match(out.text, /Infosys/);
});

test("news: up to 10 headlines, each its own page source with its date", async () => {
  const articles = Array.from({ length: 12 }, (_, i) => ({
    title: `Headline ${i}`, link: `https://news.example.com/${i}`, source: "Mint", publishedAt: `2026-12-${String(i + 1).padStart(2, "0")}`, summary: `Summary ${i}`,
  }));
  const out = await companyNews(deps({ getCompanyNews: (async () => articles.slice(0, 10)) as StockDataDeps["getCompanyNews"] }), {
    symbol: "TCS", exchange: "NSE",
  });
  assert.equal(out.sources.length, 10);
  assert.ok(out.sources.every((s) => s.kind === "page"));
  assert.equal(out.sources[3].url, "https://news.example.com/3");
  assert.match(out.sources[3].text, /Headline 3/);
  assert.match(out.sources[3].text, /2026-12-04/);
  assert.match(out.sources[3].text, /Summary 3/);
  assert.match(out.text, /2026-12-04 — Mint — Headline 3/);
});

test("ownership: promoters and insiders and institutions as %, worded for Indian companies", async () => {
  const out = await ownership(
    deps({ getOwnership: (async () => ({ insidersPercentHeld: 0.72, institutionsPercentHeld: 0.18, institutionsCount: 640 })) as StockDataDeps["getOwnership"] }),
    { symbol: "TCS", exchange: "NSE" }
  );
  assert.equal(out.sources.length, 1);
  assert.match(out.text, /72\.0%/);
  assert.match(out.text, /18\.0%/);
  assert.match(out.text, /mostly the promoter group/);
  assert.match(out.text, /no pledge data/);
});

test("ownership Yahoo does not have: says so, no source", async () => {
  const out = await ownership(deps({ getOwnership: (async () => null) as StockDataDeps["getOwnership"] }), { symbol: "X", exchange: "NSE" });
  assert.deepEqual(out.sources, []);
  assert.match(out.text, /No .* data/);
});

test("revenue Yahoo leaves out is gross profit plus cost of revenue", async () => {
  const out = await financialStatements(
    deps({
      getIncomeStatement: (async () => [
        { date: "2026-09-30", periodType: "quarterly", grossProfit: 300e7, costOfRevenue: 700e7, operatingIncome: 250e7 },
      ]) as StockDataDeps["getIncomeStatement"],
    }),
    { symbol: "TCS", exchange: "NSE", statement: "income", period: "quarterly" }
  );
  assert.match(out.text, /2026-09-30 \| ₹1,000 Cr \| ₹250 Cr/);
  assert.match(out.text, /25\.0%/);
});

test("news: when the ticker finds none, search by the company's name", async () => {
  const queries: string[] = [];
  const out = await companyNews(
    deps({
      getCompanyNews: (async () => []) as StockDataDeps["getCompanyNews"],
      getCompanyInfo: (async () => ({ name: "Tata Consultancy Services Limited" })) as unknown as StockDataDeps["getCompanyInfo"],
      searchNews: (async (query: string) => {
        queries.push(query);
        return [{ title: "TCS Q2 call highlights", link: "https://news.example.com/tcs", source: "GuruFocus", publishedAt: "2026-10-10" }];
      }) as StockDataDeps["searchNews"],
    }),
    { symbol: "TCS", exchange: "NSE" }
  );
  assert.deepEqual(queries, ["Tata Consultancy Services"]);
  assert.equal(out.sources.length, 1);
  assert.match(out.text, /TCS Q2 call highlights/);
});

test("quarterly growth compares with the same quarter a year earlier by date, even with gaps", async () => {
  const q = (date: string, revenue: number) => ({ date, periodType: "quarterly", revenue: revenue * 1e7 });
  const out = await financialStatements(
    deps({
      getIncomeStatement: (async () => [
        q("2025-06-30", 100), q("2025-12-31", 200), q("2026-03-31", 300), q("2026-06-30", 110), q("2026-09-30", 400), q("2026-12-31", 220),
      ]) as StockDataDeps["getIncomeStatement"],
    }),
    { symbol: "TCS", exchange: "NSE", statement: "income", period: "quarterly" }
  );
  const row = (date: string) => out.text.split("\n").find((l) => l.startsWith(date))!;
  assert.match(row("2026-06-30"), /\+10\.0%$/); // against 2025-06-30
  assert.match(row("2026-12-31"), /\+10\.0%$/); // against 2025-12-31, not the row four places back
  assert.match(row("2026-09-30"), /—$/); // no 2025-09-30 on file
});

test("an unknown reporting currency is never shown as rupees", async () => {
  const out = await financialStatements(
    deps({
      getIncomeStatement: (async () => [{ date: "2026-03-31", periodType: "annual", revenue: 100e6 }]) as StockDataDeps["getIncomeStatement"],
      getFinancialRatios: (async () => ({})) as StockDataDeps["getFinancialRatios"],
    }),
    { symbol: "INFY", exchange: "NSE", statement: "income", period: "annual" }
  );
  assert.deepEqual(out.sources, []);
  assert.match(out.text, /currency could not be confirmed/);
});

test("Total debt is only ever debt, never total liabilities", async () => {
  const out = await financialStatements(
    deps({
      getBalanceSheet: (async () => [
        { date: "2026-03-31", periodType: "annual", totalAssets: 900e7, totalLiabilities: 400e7 },
      ]) as StockDataDeps["getBalanceSheet"],
    }),
    { symbol: "TCS", exchange: "NSE", statement: "balance", period: "annual" }
  );
  const header = out.text.split("\n").find((l) => l.startsWith("Period"))!.split(" | ");
  const row = out.text.split("\n").find((l) => l.startsWith("2026-03-31"))!.split(" | ");
  assert.equal(row[header.indexOf("Total debt")], "—");
});

test("news sources name the company they were found for", async () => {
  const out = await companyNews(
    deps({
      getCompanyNews: (async () => [
        { title: "Q3 margins beat estimates", link: "https://news.example.com/w", source: "Mint", publishedAt: "2026-12-01" },
      ]) as StockDataDeps["getCompanyNews"],
    }),
    { symbol: "WIPRO", exchange: "NSE" }
  );
  assert.equal(out.sources[0].title, "Yahoo news for WIPRO.NS: Q3 margins beat estimates");
});

