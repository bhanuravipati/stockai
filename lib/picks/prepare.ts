/** Everything code can say about one company, fetched before any AI is used. Server only. */
import { trustedPb } from "@/lib/money";
import { fetchFigures } from "@/lib/portfolio/fetch-figures";
import { isFinancial } from "@/lib/portfolio/figures";
import { history } from "@/lib/sentiment/fetch-numbers";
import { readUniverse } from "@/lib/screener-universe";
import { getCashFlow, getFinancialRatios, getMarketSeries, getPriceHistory, getYahooTicker } from "@/lib/yfinance";
import { betaAgainst } from "./beta";
import { cashYears } from "./cash";
import { longestListing } from "./history";
import { industryMedians } from "./industry";
import type { Prepared, StartCompany } from "./run";
import { analyse } from "./technicals";
import { comparedWith } from "./universe";
import { forAgent } from "./valuation";
import { valuationFacts } from "./valuation-facts";

const NIFTY = "^NSEI";
const CHART_DAYS = 6 * 365;
/** Two years of weeks, and a little more for the first week to compare with. */
const BETA_DAYS = 750;
const known = (value: number | null | undefined): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

export async function prepareCompany(company: StartCompany): Promise<Prepared | null> {
  const { symbol, name } = company;
  // Most snapshot rows carry the BSE ticker, for which Yahoo often has weeks of prices, not years.
  const { exchange, bars } = await longestListing(getYahooTicker(symbol, company.exchange), (t) => getPriceHistory(t, CHART_DAYS));
  const data = await fetchFigures(symbol, exchange, name);
  if (!data) return null;

  const [ratios, market] = await Promise.all([
    getFinancialRatios(symbol, exchange),
    getMarketSeries([NIFTY], BETA_DAYS),
  ]);
  // A silent failure here would look like a company with no P/E, no analysts and no debt.
  if (!Object.values(ratios).some((v) => v !== undefined && v !== null)) throw new Error("Yahoo Finance did not answer for this company. Try again shortly.");
  const sector = company.sector ?? data.sector;
  const industry = company.industry ?? data.industry;
  const shares = data.marketCap ? data.marketCap / data.price : undefined;
  const rate = data.statementRate;
  const [past, cash, saved] = await Promise.all([
    history(symbol, exchange, shares, rate),
    getCashFlow(symbol, exchange),
    readUniverse(),
  ]);
  const rows = comparedWith(saved.rows, symbol);
  const usual = industryMedians(
    rows.map((r) => ({ symbol: r.symbol, industry: r.industry ?? null, sector: r.sector ?? null, peRatio: r.peRatio ?? null, priceToBook: trustedPb(r) ?? null })),
    { symbol, industry, sector }
  );
  const pe = known(ratios.peRatio);
  const pb = known(trustedPb(ratios));
  const latestProfit = data.figures.fiscal.at(-1)?.profit ?? null;
  const pricedAt = new Date();
  const valuation = valuationFacts({
    symbol, sector, industry, price: data.price, pricedAt, marketCap: data.marketCap, rows,
    pe, pb, roe: known(ratios.roe), debtToEquity: known(ratios.debtToEquity), dividendYield: known(ratios.dividendYield),
    pastPe: past.pastPERatios ?? [], profitGrowth: past.profitGrowthYears ?? null,
    freeCash: cash.filter((c) => c.periodType === "annual").map((c) => ({ year: `FY${c.date.slice(2, 4)}`, cash: rate === null || c.freeCashFlow === undefined ? null : c.freeCashFlow * rate })),
    fiscal: data.figures.fiscal, quarter: { sales: known(ratios.revenueGrowth), profit: known(ratios.earningsGrowth) },
    latestProfit, industryPe: usual.pe,
    analysts: { target: known(ratios.targetMeanPrice), count: known(ratios.numberOfAnalystOpinions) },
  });
  const record = data.items.filter((i) => i.segment === "fundamentals");

  return {
    input: {
      ...company,
      exchange,
      sector,
      industry,
      evidence: data.items.filter((i) => i.score !== null).map((i) => ({ id: i.id, text: `${i.label}: ${i.text}` })),
      headlines: data.headlines.filter((h) => /^https?:\/\//i.test(h.url)),
      cashYears: cashYears(cash, data.figures.fiscal, rate),
      valuation: forAgent(valuation),
    },
    record: record.map(({ id, label, text, score }) => ({ id, label, text, score })),
    priceFacts: {
      pe,
      pb,
      // Yahoo gives no P/E for a loss. A P/E means the last twelve months made a profit.
      lossMaking: pe === null && latestProfit !== null && latestProfit < 0,
      industryPe: usual.pe,
      industryPb: usual.pb,
      pastPe: past.pastPERatios ?? [],
    },
    analyst: { mean: known(ratios.recommendationMean), count: known(ratios.numberOfAnalystOpinions) },
    technicals: bars.length ? analyse(bars.map((b) => ({ ...b, volume: b.volume ?? 0 })), new Date()) : null,
    risk: { marketCap: data.marketCap, beta: betaAgainst(bars, market[NIFTY] ?? []), betaIndex: "nifty", debtToEquity: known(ratios.debtToEquity), financial: isFinancial(sector) },
    price: data.price,
    nifty: market[NIFTY]?.at(-1)?.close ?? null,
    pricedAt,
    valuation,
  };
}
