/**
 * The stock-data tools behind the MCP server: Yahoo Finance data from lib/yfinance.ts turned into short text,
 * plus the sources an answer may cite. Pure apart from the injected data functions, and never throws.
 */
import { formatCr, formatINR } from "@/lib/format";
import { formatPeerValue, getPeerColumn } from "@/lib/peer-columns";
import {
  getYahooTicker,
  type getBalanceSheet,
  type getCashFlow,
  type getCompanyInfo,
  type getCompanyNews,
  type getFinancialRatios,
  type getFxRateToInr,
  type getIncomeStatement,
  type getOwnership,
  type getPeerComparison,
  type getPriceHistory,
  type getQuote,
  type searchNews,
} from "@/lib/yfinance";

export interface ToolSource {
  title: string;
  url: string;
  text: string;
  /** "data": a Yahoo figure table, read in full. "page": a web page the agent may open. */
  kind: "data" | "page";
}
export interface ToolOutput {
  text: string;
  sources: ToolSource[];
}
export type Exchange = "NSE" | "BSE";

export interface StockDataDeps {
  getIncomeStatement: typeof getIncomeStatement;
  getBalanceSheet: typeof getBalanceSheet;
  getCashFlow: typeof getCashFlow;
  getFinancialRatios: typeof getFinancialRatios;
  getFxRateToInr: typeof getFxRateToInr;
  getQuote: typeof getQuote;
  getPriceHistory: typeof getPriceHistory;
  getPeerComparison: typeof getPeerComparison;
  getCompanyNews: typeof getCompanyNews;
  getOwnership: typeof getOwnership;
  getCompanyInfo: typeof getCompanyInfo;
  searchNews: typeof searchNews;
}

interface Company {
  symbol: string;
  exchange: Exchange;
}

export const NO_DATA = (what: string): ToolOutput => ({ text: `No ${what} data is available from Yahoo Finance.`, sources: [] });

const SOURCE_CHARS = 6000;
const ROWS = { quarterly: 8, annual: 5 } as const;
const YEAR_SLACK_DAYS = 20;

/** The period ending about a year before `date`. Yahoo's series has gaps, so rows are matched by date, not position. */
function yearEarlier<T extends { date: string }>(rows: T[], date: string): T | undefined {
  const target = Date.parse(date.slice(0, 10)) - 365 * 86_400_000;
  return rows.find((r) => Math.abs(Date.parse(r.date.slice(0, 10)) - target) <= YEAR_SLACK_DAYS * 86_400_000);
}

const pct = (fraction: number | undefined, signed = false) =>
  fraction == null || !Number.isFinite(fraction) ? "—" : `${signed && fraction > 0 ? "+" : ""}${(fraction * 100).toFixed(1)}%`;
const times = (n: number | undefined) => (n == null ? "—" : `${n.toFixed(1)}`);

function dataSource(ticker: string, view: string, anchor: string, title: string, text: string): ToolSource {
  return {
    title: `Yahoo Finance: ${ticker} ${title}`,
    url: `https://finance.yahoo.com/quote/${ticker}/${view}/#${anchor}`,
    text: text.slice(0, SOURCE_CHARS),
    kind: "data",
  };
}

/** One data answer: the text is the table itself, so any MCP client sees what the agent cites. */
function answer(source: ToolSource): ToolOutput {
  return { text: `${source.title}\n${source.text}`, sources: [source] };
}

async function guarded(what: string, work: () => Promise<ToolOutput>): Promise<ToolOutput> {
  try {
    return await work();
  } catch {
    return NO_DATA(what);
  }
}

type Statement = "income" | "balance" | "cash_flow";

/** Yahoo's quarterly series often leaves out total revenue; gross profit plus cost of revenue is the same figure. */
const revenue = (r: Record<string, number | undefined>) =>
  r.revenue ?? (r.grossProfit != null && r.costOfRevenue != null ? r.grossProfit + r.costOfRevenue : undefined);
type Column = [label: string, read: (row: Record<string, number | undefined>, earlier?: Record<string, number | undefined>) => string];

const STATEMENTS: Record<Statement, { title: string; view: string; columns: (cr: (v?: number) => string) => Column[] }> = {
  income: {
    title: "income statement",
    view: "financials",
    columns: (cr) => [
      ["Revenue", (r) => cr(revenue(r))],
      ["Operating profit", (r) => cr(r.operatingIncome)],
      ["Net profit", (r) => cr(r.netIncome)],
      ["Operating margin", (r) => (revenue(r) ? pct((r.operatingIncome ?? NaN) / revenue(r)!) : "—")],
      ["Net margin", (r) => (revenue(r) ? pct((r.netIncome ?? NaN) / revenue(r)!) : "—")],
      ["Revenue growth (YoY)", (r, e) => (revenue(r) && e && revenue(e) ? pct(revenue(r)! / revenue(e)! - 1, true) : "—")],
    ],
  },
  balance: {
    title: "balance sheet",
    view: "balance-sheet",
    columns: (cr) => [
      ["Total assets", (r) => cr(r.totalAssets)],
      ["Equity", (r) => cr(r.stockholdersEquity)],
      ["Total debt", (r) => cr(r.totalDebt)],
      ["Cash", (r) => cr(r.cashAndCashEquivalents)],
      ["Receivables", (r) => cr(r.accountsReceivable)],
      ["Inventory", (r) => cr(r.inventory)],
    ],
  },
  cash_flow: {
    title: "cash flow",
    view: "cash-flow",
    columns: (cr) => [
      ["Operating cash flow", (r) => cr(r.operatingCashFlow)],
      ["Capex", (r) => cr(r.capitalExpenditure)],
      ["Free cash flow", (r) => cr(r.freeCashFlow)],
    ],
  },
};

export async function financialStatements(
  deps: StockDataDeps,
  { symbol, exchange, statement, period }: Company & { statement: Statement; period: "annual" | "quarterly" }
): Promise<ToolOutput> {
  const what = `${period} ${STATEMENTS[statement].title}`;
  return guarded(what, async () => {
    const ticker = getYahooTicker(symbol, exchange);
    const load = { income: deps.getIncomeStatement, balance: deps.getBalanceSheet, cash_flow: deps.getCashFlow }[statement];
    const [all, ratios] = await Promise.all([load(symbol, exchange), deps.getFinancialRatios(symbol, exchange)]);
    const rows = (all as unknown as (Record<string, number | undefined> & { date: string; periodType: string })[])
      .filter((r) => r.periodType === period)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!rows.length) return NO_DATA(what);

    // getFinancialRatios returns {} when Yahoo fails; assuming INR would show dollars as rupees.
    const currency = ratios.financialCurrency;
    if (!currency) {
      return { text: `The ${what}'s reporting currency could not be confirmed, so its figures are not shown.`, sources: [] };
    }
    const rate = await deps.getFxRateToInr(currency);
    if (rate == null) {
      return { text: `The ${what} is reported in ${currency} and could not be converted to rupees.`, sources: [] };
    }
    const cr = (v?: number) => (v == null ? "—" : formatCr(Math.round(((v * rate) / 1e7) * 10) / 10));
    const columns = STATEMENTS[statement].columns(cr);
    const shown = rows.slice(-ROWS[period]);
    const body = shown.map((row) => {
      const earlier = yearEarlier(rows, row.date);
      return [row.date.slice(0, 10), ...columns.map(([, read]) => read(row, earlier))].join(" | ");
    });
    const note = currency === "INR" ? "₹ Cr" : `₹ Cr, converted from ${currency} at ${rate.toFixed(2)}`;
    const table = [`Figures in ${note}.`, ["Period", ...columns.map(([label]) => label)].join(" | "), ...body].join("\n");
    return answer(dataSource(ticker, STATEMENTS[statement].view, `financial_statements-${statement}-${period}`, what, table));
  });
}

export async function keyRatios(deps: StockDataDeps, { symbol, exchange }: Company): Promise<ToolOutput> {
  return guarded("key ratio", async () => {
    const ticker = getYahooTicker(symbol, exchange);
    const r = await deps.getFinancialRatios(symbol, exchange);
    if (!r || Object.values(r).every((v) => v == null)) return NO_DATA("key ratio");
    const lines = [
      `Valuation: P/E ${times(r.peRatio)}, P/B ${times(r.priceToBook)}, PEG ${times(r.pegRatio)}`,
      `Returns: ROE ${pct(r.roe)}, ROA ${pct(r.roa)}`,
      `Margins: operating ${pct(r.operatingMargin)}, net ${pct(r.profitMargin)}`,
      `Growth (latest quarter, year on year): revenue ${pct(r.revenueGrowth, true)}, earnings ${pct(r.earningsGrowth, true)}`,
      `Debt: debt-to-equity ${r.debtToEquity == null ? "—" : `${(r.debtToEquity / 100).toFixed(2)}x`}, current ratio ${times(r.currentRatio)}`,
      `Dividends: yield ${pct(r.dividendYield)}, payout ${pct(r.payoutRatio)}`,
      `Analysts: mean target ${r.targetMeanPrice == null ? "—" : formatINR(r.targetMeanPrice, { decimals: 0 })}` +
        ` (low ${r.targetLowPrice == null ? "—" : formatINR(r.targetLowPrice, { decimals: 0 })},` +
        ` high ${r.targetHighPrice == null ? "—" : formatINR(r.targetHighPrice, { decimals: 0 })}),` +
        ` rating ${r.recommendationKey ?? "—"} from ${r.numberOfAnalystOpinions ?? 0} analysts`,
    ];
    return answer(dataSource(ticker, "key-statistics", "key_ratios", "key ratios", lines.join("\n")));
  });
}

const DAY = 86_400_000;
const PERIODS: [label: string, days: number][] = [["1M", 30], ["6M", 182], ["1Y", 365], ["3Y", 1095], ["5Y", 1825]];

export async function pricePerformance(deps: StockDataDeps, { symbol, exchange }: Company): Promise<ToolOutput> {
  return guarded("price history", async () => {
    const ticker = getYahooTicker(symbol, exchange);
    const bars = [...(await deps.getPriceHistory(symbol, 5 * 365 + 30, exchange))].sort((a, b) => a.date.localeCompare(b.date));
    if (bars.length < 2) return NO_DATA("price history");
    const last = bars.at(-1)!;
    const lastTime = Date.parse(last.date.slice(0, 10));
    const closeOnOrBefore = (time: number) => bars.filter((b) => Date.parse(b.date.slice(0, 10)) <= time).at(-1)?.close;
    const returns = PERIODS.map(([label, days]) => {
      const then = closeOnOrBefore(lastTime - days * DAY);
      return `${label}: ${then ? pct(last.close / then - 1, true) : "—"}`;
    });
    const year = bars.filter((b) => Date.parse(b.date.slice(0, 10)) > lastTime - 365 * DAY).map((b) => b.close);
    const high = Math.max(...year);
    const low = Math.min(...year);
    const lines = [
      `Last close ${formatINR(last.close)} on ${last.date.slice(0, 10)}.`,
      `Returns: ${returns.join(", ")}`,
      `52-week range ${formatINR(low)} to ${formatINR(high)}; ${((last.close / high - 1) * 100).toFixed(1)}% from the 52-week high.`,
    ];
    return answer(dataSource(ticker, "history", "price_performance", "price performance", lines.join("\n")));
  });
}

const PEER_KEYS = ["marketCap", "peRatio", "priceToBook", "roe", "netMargin", "revenueGrowth", "debtToEquity"];
const MAX_PEERS = 10;

export async function peerComparison(deps: StockDataDeps, { symbol, exchange }: Company): Promise<ToolOutput> {
  return guarded("peer comparison", async () => {
    const ticker = getYahooTicker(symbol, exchange);
    const { companies } = await deps.getPeerComparison(symbol, exchange);
    if (!companies?.length) return NO_DATA("peer comparison");
    const columns = PEER_KEYS.map((key) => getPeerColumn(key)!);
    const rows = companies.slice(0, MAX_PEERS).map((c) => {
      const name = `${c.name} (${c.symbol})${c.isCurrent ? " (this company)" : ""}`;
      const values = columns.map((col) => formatPeerValue(col, (c as unknown as Record<string, number | undefined>)[col.key]));
      return [name, ...values].join(" | ");
    });
    const table = [
      ["Company", ...columns.map((c) => c.label)].join(" | "),
      ...rows,
      "Debt / Equity is a percent as Yahoo reports it (100 means debt equals equity).",
    ].join("\n");
    return answer(dataSource(ticker, "community", "peer_comparison", "peer comparison", table));
  });
}

const MAX_NEWS = 10;

export async function companyNews(deps: StockDataDeps, { symbol, exchange }: Company): Promise<ToolOutput> {
  return guarded("news", async () => {
    let articles = (await deps.getCompanyNews(symbol, exchange, MAX_NEWS)).slice(0, MAX_NEWS);
    if (!articles.length) {
      // Yahoo often tags no news to .NS/.BO tickers; the company's name finds it. The bare symbol may be another company.
      const name = (await deps.getCompanyInfo(symbol, exchange))?.name;
      // Yahoo's news search misses "… Limited", so the legal suffix goes.
      const query = name?.replace(/[\s,]+(limited|ltd\.?)$/i, "").trim();
      if (query) articles = (await deps.searchNews(query, MAX_NEWS)).slice(0, MAX_NEWS);
    }
    if (!articles.length) return NO_DATA("news");
    const date = (a: { publishedAt: string }) => a.publishedAt.slice(0, 10);
    const ticker = getYahooTicker(symbol, exchange);
    const sources: ToolSource[] = articles.map((a) => ({
      // Named for the company asked about, so a peer's news is never cited as the subject company's.
      title: `Yahoo news for ${ticker}: ${a.title}`,
      url: a.link,
      text: [a.title, `${date(a)} — ${a.source}`, a.summary ?? ""].filter(Boolean).join("\n"),
      kind: "page",
    }));
    const list = articles.map((a) => `${date(a)} — ${a.source} — ${a.title}`).join("\n");
    return { text: `Yahoo Finance news for ${getYahooTicker(symbol, exchange)}, newest first:\n${list}`, sources };
  });
}

export async function ownership(deps: StockDataDeps, { symbol, exchange }: Company): Promise<ToolOutput> {
  return guarded("ownership", async () => {
    const ticker = getYahooTicker(symbol, exchange);
    const o = await deps.getOwnership(symbol, exchange);
    if (!o || (o.insidersPercentHeld == null && o.institutionsPercentHeld == null)) return NO_DATA("ownership");
    const lines = [
      `Insiders hold ${pct(o.insidersPercentHeld)} (for Indian companies Yahoo's insider figure is mostly the promoter group).`,
      `Institutions hold ${pct(o.institutionsPercentHeld)}${o.institutionsCount ? ` across ${o.institutionsCount} institutions` : ""}.`,
      "Yahoo has no pledge data; promoter pledges must come from exchange filings or news.",
    ];
    return answer(dataSource(ticker, "holders", "ownership", "ownership", lines.join("\n")));
  });
}

