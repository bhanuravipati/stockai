/**
 * The stock-data tools behind the MCP server: Yahoo Finance data from lib/yfinance.ts turned into short text,
 * plus the sources an answer may cite. Pure apart from the injected data functions, and never throws.
 */
import { formatCr, formatINR } from "@/lib/format";
import { latestYearProfit, statementRate } from "@/lib/money";
import { formatPeerValue, getPeerColumn, toChartValue } from "@/lib/peer-columns";
import {
  getYahooTicker,
  reportsNetRevenue,
  type getBalanceSheet,
  type getCashFlow,
  type getCompanyInfo,
  type getCompanyNews,
  type getFinancialRatios,
  type getFxRateToInr,
  type getIncomeStatement,
  type getMarketSeries,
  type getOwnership,
  type getPeerComparison,
  type getPriceHistory,
  type getQuote,
  type searchNews,
} from "@/lib/yfinance";

export interface ToolRow {
  /** Stable id a citation can name, such as `netIncome`. */
  id: string;
  label: string;
  /** Set when the row is not in the table's own unit. */
  unit: string;
  /** Keyed by period end date, or "latest". */
  values: Record<string, number | null>;
}
/** The same figures as the text, unrounded, for callers that calculate with them. */
export interface ToolTable {
  unit: string;
  rows: ToolRow[];
}

export interface ToolSource {
  title: string;
  url: string;
  text: string;
  /** "data": a Yahoo figure table, read in full. "page": a web page the agent may open. */
  kind: "data" | "page";
  table?: ToolTable;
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
  getMarketSeries: typeof getMarketSeries;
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

function dataSource(ticker: string, view: string, anchor: string, title: string, text: string, table?: ToolTable): ToolSource {
  return {
    title: `Yahoo Finance: ${ticker} ${title}`,
    url: `https://finance.yahoo.com/quote/${ticker}/${view}/#${anchor}`,
    text: text.slice(0, SOURCE_CHARS),
    kind: "data",
    ...(table ? { table } : {}),
  };
}

/** Drops binary noise such as 12.000000000000002 without rounding anything a reader could see. */
const exact = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? null : Number(n.toPrecision(12)));
const latest = (id: string, label: string, unit: string, value: number | null | undefined): ToolRow => ({
  id,
  label,
  unit,
  values: { latest: exact(value) },
});
const percent = (fraction: number | null | undefined) => (fraction == null ? null : fraction * 100);
const CRORE = 1e7;

/** "netIncome" → "Net income" */
const words = (key: string) => {
  const spaced = key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

/** Every figure Yahoo returned for the statement, one row per line item. */
function statementTable(rows: StatementRow[], rate: number, netRevenue: boolean): ToolTable {
  const ids = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((id) => rows.some((r) => typeof r[id] === "number"));
  return {
    unit: "INR Cr",
    rows: ids.map((id) => {
      const [unit, scale] = /Eps$/.test(id)
        ? ["INR", rate]
        : /Shares$/.test(id)
          ? ["shares", 1]
          : id === "taxRateForCalcs"
            ? ["%", 100]
            : ["INR Cr", rate / CRORE];
      return {
        id,
        label: id === "operatingRevenue" && netRevenue ? "Net revenue (after interest cost)" : words(id),
        unit,
        values: Object.fromEntries(rows.map((r) => [r.date.slice(0, 10), exact(r[id] == null ? null : (r[id] as number) * scale)])),
      };
    }),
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

type StatementRow = Record<string, number | undefined> & { date: string; periodType: string };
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
    const rows = (all as unknown as StatementRow[])
      .filter((r) => r.periodType === period)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!rows.length) return NO_DATA(what);

    /** The label can be wrong, so the yearly profit is checked against the market value and P/E. */
    const checkedRate = async (labelledRate: number | null, peRatio: number) => {
      const [info, income] = await Promise.all([deps.getCompanyInfo(symbol, exchange), statement === "income" ? all : deps.getIncomeStatement(symbol, exchange)]);
      return statementRate({ rate: labelledRate, profit: latestYearProfit(income), expectedProfit: info?.marketCap ? info.marketCap / peRatio : null });
    };

    // getFinancialRatios returns {} when Yahoo fails; assuming INR would show dollars as rupees.
    const currency = ratios.financialCurrency;
    if (!currency) {
      return { text: `The ${what}'s reporting currency could not be confirmed, so its figures are not shown.`, sources: [] };
    }
    const labelled = await deps.getFxRateToInr(currency);
    const rate = labelled === 1 || !ratios.peRatio ? labelled : await checkedRate(labelled, ratios.peRatio);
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
    const note = rate === 1 ? "₹ Cr" : `₹ Cr, converted from ${currency} at ${rate.toFixed(2)}`;
    const table = [`Figures in ${note}.`, ["Period", ...columns.map(([label]) => label)].join(" | "), ...body].join("\n");
    const netRevenue = statement === "income" && reportsNetRevenue(all as Parameters<typeof reportsNetRevenue>[0]);
    const figures = statementTable(rows, rate, netRevenue);
    return answer(dataSource(ticker, STATEMENTS[statement].view, `financial_statements-${statement}-${period}`, what, table, figures));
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
    const table = {
      unit: "x",
      rows: [
        latest("peRatio", "P/E", "x", r.peRatio),
        latest("priceToBook", "P/B", "x", r.priceToBook),
        latest("pegRatio", "PEG", "x", r.pegRatio),
        latest("beta", "Beta", "x", r.beta),
        latest("roe", "Return on equity", "%", percent(r.roe)),
        latest("roa", "Return on assets", "%", percent(r.roa)),
        latest("operatingMargin", "Operating margin", "%", percent(r.operatingMargin)),
        latest("profitMargin", "Net margin", "%", percent(r.profitMargin)),
        latest("revenueGrowth", "Revenue growth, latest quarter year on year", "%", percent(r.revenueGrowth)),
        latest("earningsGrowth", "Earnings growth, latest quarter year on year", "%", percent(r.earningsGrowth)),
        latest("debtToEquity", "Debt to equity", "x", r.debtToEquity == null ? null : r.debtToEquity / 100),
        latest("currentRatio", "Current ratio", "x", r.currentRatio),
        latest("dividendYield", "Dividend yield", "%", percent(r.dividendYield)),
        latest("payoutRatio", "Dividend payout", "%", percent(r.payoutRatio)),
        latest("targetMeanPrice", "Analysts' mean target price", "INR", r.targetMeanPrice),
        latest("targetLowPrice", "Analysts' lowest target price", "INR", r.targetLowPrice),
        latest("targetHighPrice", "Analysts' highest target price", "INR", r.targetHighPrice),
        latest("recommendationMean", "Analysts' average rating, 1 strong buy to 5 sell", "rating", r.recommendationMean),
        latest("analystCount", "Analysts covering the company", "analysts", r.numberOfAnalystOpinions),
      ],
    };
    return answer(dataSource(ticker, "key-statistics", "key_ratios", "key ratios", lines.join("\n"), table));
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
    const table = {
      unit: "%",
      rows: [
        latest("lastClose", `Last close on ${last.date.slice(0, 10)}`, "INR", last.close),
        latest("high52w", "52-week high", "INR", high),
        latest("low52w", "52-week low", "INR", low),
        ...PERIODS.map(([label, days]) => {
          const then = closeOnOrBefore(lastTime - days * DAY);
          return latest(`return${label}`, `Share price return over ${label}`, "%", then ? (last.close / then - 1) * 100 : null);
        }),
      ],
    };
    return answer(dataSource(ticker, "history", "price_performance", "price performance", lines.join("\n"), table));
  });
}

const PEER_KEYS = ["marketCap", "peRatio", "priceToBook", "roe", "netMargin", "revenueGrowth", "debtToEquity"];
/** EV/EBITDA is in the table only, so the text stays as it was. */
const PEER_TABLE_KEYS = [...PEER_KEYS, "evToEbitda"];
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
    const figures: ToolTable = {
      unit: "x",
      rows: companies.slice(0, MAX_PEERS).flatMap((c) =>
        PEER_TABLE_KEYS.map((key) => {
          const column = getPeerColumn(key)!;
          const value = toChartValue(column, (c as unknown as Record<string, number | undefined>)[key]);
          const unit = column.format === "cr" ? "INR Cr" : column.format === "percent" ? "%" : "x";
          // Yahoo gives debt to equity as a percent.
          return latest(`${c.symbol}.${key}`, `${c.name}: ${column.label}`, unit, key === "debtToEquity" && value != null ? value / 100 : value);
        })
      ),
    };
    return answer(dataSource(ticker, "community", "peer_comparison", "peer comparison", table, figures));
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
    const table = {
      unit: "%",
      rows: [
        latest("insidersPercentHeld", "Held by insiders, mostly the promoter group", "%", percent(o.insidersPercentHeld)),
        latest("institutionsPercentHeld", "Held by institutions", "%", percent(o.institutionsPercentHeld)),
      ],
    };
    return answer(dataSource(ticker, "holders", "ownership", "ownership", lines.join("\n"), table));
  });
}


export async function companyProfile(deps: StockDataDeps, { symbol, exchange }: Company): Promise<ToolOutput> {
  return guarded("company profile", async () => {
    const ticker = getYahooTicker(symbol, exchange);
    const [info, quote] = await Promise.all([deps.getCompanyInfo(symbol, exchange), deps.getQuote(symbol, exchange)]);
    if (!info?.name) return NO_DATA("company profile");
    const lines = [
      `Name: ${info.name}`,
      `Sector: ${info.sector ?? "not given"}`,
      `Industry: ${info.industry ?? "not given"}`,
      ...(info.description ? [`Business: ${info.description}`] : []),
    ];
    const table = {
      unit: "INR",
      rows: [
        latest("price", "Share price", "INR", quote?.price),
        latest("marketCap", "Market capitalisation", "INR Cr", info.marketCap == null ? null : info.marketCap / CRORE),
      ],
    };
    return answer(dataSource(ticker, "profile", "company_profile", "company profile", lines.join("\n"), table));
  });
}

/** The same set for every company; the macro agent uses what matters to it. */
const MARKETS: [id: string, ticker: string, label: string, unit: string][] = [
  ["usd_inr", "INR=X", "Rupees per US dollar", "INR"],
  ["brent", "BZ=F", "Brent crude oil", "USD per barrel"],
  ["nifty_50", "^NSEI", "NIFTY 50", "index points"],
  ["nifty_bank", "^NSEBANK", "NIFTY Bank", "index points"],
  ["india_vix", "^INDIAVIX", "India VIX", "index points"],
  ["us_10y_yield", "^TNX", "US 10-year government bond yield", "%"],
  ["gold", "GC=F", "Gold", "USD per ounce"],
  ["silver", "SI=F", "Silver", "USD per ounce"],
  ["copper", "HG=F", "Copper", "USD per pound"],
  ["aluminium", "ALI=F", "Aluminium", "USD per tonne"],
  ["natural_gas", "NG=F", "US natural gas", "USD per mmBtu"],
];
const MARKET_DAYS = 400;
const MARKET_WINDOWS: [id: string, label: string, days: number][] = [["3m", "3 months", 91], ["1y", "1 year", 365]];
const MARKET_SLACK_DAYS = 10;

export async function marketSeries(deps: StockDataDeps): Promise<ToolOutput> {
  return guarded("market", async () => {
    const all = await deps.getMarketSeries(MARKETS.map(([, ticker]) => ticker), MARKET_DAYS);
    const rows: ToolRow[] = [];
    const lines: string[] = [];
    for (const [id, ticker, label, unit] of MARKETS) {
      const points = [...(all[ticker] ?? [])].sort((a, b) => a.date.localeCompare(b.date));
      const last = points.at(-1);
      rows.push(latest(id, last ? `${label} on ${last.date}` : label, unit, last?.close));
      const changes = MARKET_WINDOWS.map(([window, name, days]) => {
        const target = last ? Date.parse(last.date) - days * DAY : 0;
        const then = points.filter((p) => Date.parse(p.date) <= target && Date.parse(p.date) >= target - MARKET_SLACK_DAYS * DAY).at(-1);
        // A yield's move is the difference between two percentages, not a percent of one.
        const [value, changeUnit] =
          unit === "%"
            ? [last && then ? last.close - then.close : null, "percentage points"]
            : [last && then ? (last.close / then.close - 1) * 100 : null, "%"];
        rows.push(latest(`${id}_${window}_change`, `${label}: change over ${name}`, changeUnit, value));
        return `${name} ${value == null ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(1)} ${changeUnit}`}`;
      });
      lines.push(last ? `${label}: ${last.close.toFixed(2)} ${unit} on ${last.date}; ${changes.join("; ")}` : `${label}: not available`);
    }
    if (rows.every((r) => r.values.latest == null)) return NO_DATA("market");
    return answer({
      title: "Yahoo Finance: market indicators",
      url: "https://finance.yahoo.com/markets/",
      text: lines.join("\n"),
      kind: "data",
      table: { unit: "index points", rows },
    });
  });
}
