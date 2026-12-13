import type { Answer, AnswerScore, Source } from "./types";

export interface NumbersInput {
  sector?: string;
  industry?: string;
  marketCap?: number; // rupees
  price?: number;
  twoHundredDayAverage?: number;
  peRatio?: number;
  peerPeRatios: number[];
  revenueGrowth?: number; // fraction: 0.15 = 15%
  earningsGrowth?: number;
  operatingCashflow?: number;
  freeCashflow?: number;
  debtToEquity?: number; // Yahoo percent: 45 = 0.45x
  recommendationMean?: number; // 1 = strong buy, 5 = sell
  analystCount?: number;
}

type Result = [AnswerScore | null, string];

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

/** First of the +2, +1, 0, -1 limits the value passes; otherwise -2. */
function band(passes: [boolean, boolean, boolean, boolean]): AnswerScore {
  const i = passes.indexOf(true);
  return ([2, 1, 0, -1] as const)[i] ?? -2;
}

const atLeast = (v: number, a: number, b: number, c: number, d: number) => band([v >= a, v >= b, v >= c, v >= d]);
const atMost = (v: number, a: number, b: number, c: number, d: number) => band([v <= a, v <= b, v <= c, v <= d]);

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function valuation({ peRatio, peerPeRatios }: NumbersInput): Result {
  const peers = peerPeRatios.filter((p) => p > 0);
  if (!peRatio || peRatio <= 0 || peers.length < 2) return [null, "Not enough P/E data to compare with peers."];
  const mid = median(peers);
  return [
    atMost(peRatio / mid, 0.7, 0.9, 1.1, 1.4),
    `The P/E is ${peRatio.toFixed(1)} against a typical ${mid.toFixed(1)} for similar companies.`,
  ];
}

function growth(value: number | undefined, what: string): Result {
  if (value == null) return [null, `No ${what} growth figure available.`];
  const direction = value >= 0 ? "grew" : "fell";
  return [atLeast(value, 0.2, 0.1, 0.03, -0.05), `${what[0].toUpperCase()}${what.slice(1)} ${direction} ${pct(Math.abs(value))} year on year.`];
}

function cashConversion({ sector, operatingCashflow: ocf, freeCashflow: fcf }: NumbersInput): Result {
  if (sector === "Financial Services") return [null, "Cash-flow measures do not apply to financial companies."];
  if (ocf == null) return [null, "No cash-flow figures available."];
  if (ocf <= 0) return [-2, "The day-to-day business is losing cash."];
  if (fcf == null) return [null, "No free cash-flow figure available."];
  if (fcf < 0) return [-1, "After investment spending, the company is using more cash than it makes."];
  const ratio = fcf / ocf;
  const score: AnswerScore = ratio >= 0.6 ? 2 : ratio >= 0.3 ? 1 : 0;
  return [score, `${pct(ratio)} of operating cash is left over after investment spending.`];
}

function debtLevel({ sector, debtToEquity }: NumbersInput): Result {
  if (sector === "Financial Services") return [null, "Debt-to-equity does not apply to financial companies."];
  if (debtToEquity == null) return [null, "No debt figure available."];
  return [atMost(debtToEquity, 20, 60, 120, 200), `Debt is ${(debtToEquity / 100).toFixed(2)} times shareholders' equity.`];
}

function priceTrend({ price, twoHundredDayAverage: avg }: NumbersInput): Result {
  if (!price || !avg) return [null, "No price trend data available."];
  const gap = price / avg - 1;
  const side = gap >= 0 ? "above" : "below";
  return [atLeast(gap, 0.15, 0.03, -0.03, -0.15), `The share price is ${pct(Math.abs(gap))} ${side} its 200-day average.`];
}

function analystView({ recommendationMean: mean, analystCount: count }: NumbersInput): Result {
  if (mean == null || !count || count < 3) return [null, "Fewer than three analysts cover this company."];
  return [
    atMost(mean, 1.8, 2.4, 3.2, 3.8),
    `${count} analysts average ${mean.toFixed(1)} on a scale from 1 (strong buy) to 5 (sell).`,
  ];
}

export function scoreNumbers(input: NumbersInput, ticker: string): { answers: Answer[]; source: Source } {
  const results: Record<string, Result> = {
    valuation: valuation(input),
    revenue_growth: growth(input.revenueGrowth, "revenue"),
    profit_growth: growth(input.earningsGrowth, "profit"),
    cash_conversion: cashConversion(input),
    debt_level: debtLevel(input),
    price_trend: priceTrend(input),
    analyst_view: analystView(input),
  };
  return {
    answers: Object.entries(results).map(([questionId, [score, reason]]) => ({
      questionId,
      score,
      reason,
      sourceIds: ["yahoo"],
    })),
    source: { id: "yahoo", url: `https://finance.yahoo.com/quote/${encodeURIComponent(ticker)}`, title: "Yahoo Finance" },
  };
}
