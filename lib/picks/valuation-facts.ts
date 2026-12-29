/** Puts every viewpoint on one company's price together. Pure, no AI. */
import { formatCr } from "@/lib/format";
import { isFinancial } from "@/lib/portfolio/figures";
import { median, type ProfitGrowth } from "@/lib/sentiment/numbers";
import type { PeerFetchResult } from "@/lib/yfinance";
import { bookValue, cashValue, growthAssumed, investorChecks, LONG_TERM_GROWTH, ownPast, REQUIRED_RETURN, worthItsBook } from "./fair-price";
import { growthChecks, type GrowthInput } from "./growth";
import { peerViews } from "./peers";
import type { ValuationFacts, View } from "./score-types";

const MIN_ANALYSTS = 3;
/** Beyond these the search in growthAssumed has run into its own limits. */
const ODD_GROWTH: [number, number] = [-0.25, 0.95];
const pct = (n: number) => `${(n * 100).toFixed(Math.abs(n) < 0.1 ? 1 : 0)}%`;

export interface ValuationInput {
  symbol: string;
  sector: string | null;
  industry: string | null;
  price: number;
  pricedAt: Date;
  /** In rupees, as is all other money here. */
  marketCap: number | null;
  /** The market snapshot. */
  rows: PeerFetchResult[];
  pe: number | null;
  pb: number | null;
  /** 0.15 means 15%. */
  roe: number | null;
  /** Yahoo's percentage: 100 means debt equals equity. */
  debtToEquity: number | null;
  dividendYield: number | null;
  pastPe: number[];
  profitGrowth: ProfitGrowth | null;
  /** Free cash flow of each financial year, oldest first; null where it is missing. */
  freeCash: { year: string; cash: number | null }[];
  fiscal: GrowthInput["fiscal"];
  /** The latest quarter against a year before; 0.15 means 15%. */
  quarter: { sales: number | null; profit: number | null };
  latestProfit: number | null;
  industryPe: number | null;
  analysts: { target: number | null; count: number | null };
}

function assumption({ price, marketCap, industryPe, latestProfit }: ValuationInput, cash: number[]): string | null {
  if (latestProfit !== null && latestProfit < 0) {
    if (!marketCap || !industryPe) return null;
    return `To be worth today's price at ${industryPe.toFixed(1)} times yearly profit, the usual for similar companies, it would need to earn ${formatCr(Math.round(marketCap / industryPe / 1e7))} a year. It lost ${formatCr(Math.round(-latestProfit / 1e7))} last year.`;
  }
  const growth = growthAssumed(price, cash);
  if (growth === null) return null;
  const ease = `easing to ${pct(LONG_TERM_GROWTH)} over ten years`;
  if (growth < ODD_GROWTH[0]) return "Today's price would be fair even if its free cash flow shrank sharply.";
  if (growth > ODD_GROWTH[1]) return `Today's price is fair only if its free cash flow nearly doubles next year, with that growth ${ease}.`;
  return `Today's price is fair if its free cash flow ${growth < 0 ? "shrinks" : "grows"} ${pct(Math.abs(growth))} next year, with that rate ${ease}.`;
}

const CASH_YEARS = 3;
const and = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]);

/** Why there is no value from the business itself. */
function businessGap({ sector, industry, pb, roe, marketCap, freeCash }: ValuationInput): string {
  if (isFinancial(sector)) {
    if (!worthItsBook(industry)) return "The business itself is not valued: it is not a lender or an insurer, so its book value says little, and its cash flow can include clients' money.";
    if (!pb || pb <= 0 || roe === null) return "The business itself is not valued: its book value or return on equity is not known.";
    return `The business itself is not valued: its return on equity of ${pct(roe)} is not above the ${pct(LONG_TERM_GROWTH)} long-term growth this method allows for.`;
  }
  const last = freeCash.slice(-CASH_YEARS);
  const bad = last.filter((y) => y.cash !== null && y.cash <= 0).map((y) => y.year);
  if (bad.length) return `The business itself is not valued (DCF): that needs three straight years of positive free cash flow, and it was not positive in ${and(bad)}.`;
  if (!marketCap || last.length < CASH_YEARS || last.some((y) => y.cash === null)) return "The business itself is not valued (DCF): Yahoo Finance does not have three straight years of free cash flow for it.";
  return "The business itself is not valued.";
}

export function valuationFacts(input: ValuationInput): ValuationFacts {
  const { symbol, sector, price, pricedAt, marketCap, rows, pe, pb, roe, pastPe, profitGrowth, analysts } = input;
  const financial = isFinancial(sector);
  const shares = marketCap ? marketCap / price : null;
  const cash = financial || !shares ? [] : input.freeCash.map(({ cash: c }) => (c === null ? NaN : c / shares));
  const { industry, leaders, top } = peerViews(symbol, rows);

  const pastPrice = ownPast(pe ? price / pe : null, pastPe);
  const past: View | null = pastPrice === null ? null : { id: "past", price: pastPrice, basis: `P/E ${pe!.toFixed(1)} against its usual ${median(pastPe).toFixed(1)} over ${pastPe.length} years.` };

  const growth = profitGrowth && !profitGrowth.uneven ? profitGrowth.rate : LONG_TERM_GROWTH;
  const cashPrice = cashValue({ yearly: cash, growth });
  const bookPrice = financial && worthItsBook(input.industry) ? bookValue(pb ? price / pb : null, roe) : null;
  const business: View | null = bookPrice !== null
    ? { id: "business", price: bookPrice, basis: `Book value, given a ${pct(roe!)} return on equity where investors want ${pct(REQUIRED_RETURN)}.` }
    : cashPrice !== null
      ? { id: "business", price: cashPrice, basis: `Ten years of free cash flow and after, starting from its three-year average, at a ${pct(REQUIRED_RETURN)} required return.` }
      : null;

  return {
    price,
    pricedAt: pricedAt.toISOString(),
    views: [industry, leaders, past, business].filter((v) => v !== null),
    leaders: top,
    checks: investorChecks({
      sector: sector ?? undefined, price, peRatio: pe ?? undefined, priceToBook: pb ?? undefined, roe: roe ?? undefined, debtToEquity: input.debtToEquity ?? undefined,
      dividendYield: input.dividendYield ?? undefined, profitGrowthYears: profitGrowth ?? undefined, peerPeRatios: [],
    }),
    growth: growthChecks({
      fiscal: input.fiscal, financial, quarterSales: input.quarter.sales, quarterProfit: input.quarter.profit,
      pe, forwardPe: rows.find((r) => r.symbol === symbol)?.forwardPE ?? null,
    }),
    businessNote: business ? null : businessGap(input),
    assumes: financial && !(input.latestProfit !== null && input.latestProfit < 0) ? null : assumption(input, cash),
    analystTarget: analysts.target && (analysts.count ?? 0) >= MIN_ANALYSTS ? analysts.target : null,
    cashRange: cashPrice === null ? null : { low: cashValue({ yearly: cash, growth, required: REQUIRED_RETURN + 0.01 })!, high: cashValue({ yearly: cash, growth, required: REQUIRED_RETURN - 0.01 })! },
  };
}
