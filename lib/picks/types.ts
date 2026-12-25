import { z } from "zod";
import { isSymbol } from "@/lib/portfolio/symbols";
import type { PeerFetchResult } from "@/lib/yfinance";

export type PartId = "quality" | "growth" | "value" | "safety";

export interface RankedRow {
  company: PeerFetchResult;
  score: number | null;
  parts: Record<PartId, number | null>;
  known: number;
  financial: boolean;
  usesSector: boolean;
}

/** One day, week or month of prices. `date` is its last trading day, as YYYY-MM-DD. */
export interface PriceBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type SignalId = "longTrend" | "averageCross" | "weeklyTrend" | "monthlyTrend" | "momentum" | "room";

export interface Signal {
  id: SignalId;
  label: string;
  /** -2 to +2, or null when it cannot be worked out. */
  points: number | null;
  /** One plain sentence for the investor. */
  sentence: string;
}

export type Timeframe = "day" | "week" | "month";

export interface Series {
  /** Names of the moving averages, in the same order as each point's `averages`. */
  names: string[];
  points: { date: string; close: number; averages: (number | null)[] }[];
}

export interface Technicals {
  enoughHistory: boolean;
  /** 0 to 100, or null without enough history. */
  score: number | null;
  outlook: "bullish" | "neutral" | "bearish" | null;
  price: number | null;
  asOf: string | null;
  rsi: { daily: number | null; weekly: number | null };
  support: number | null;
  resistance: number | null;
  signals: Signal[];
  series: Record<Timeframe, Series>;
}

const domain = z.enum(["business", "growth", "news", "impact", "crowd"]);
const points = z.union([z.literal(-2), z.literal(-1), z.literal(0), z.literal(1), z.literal(2)]);
const severity = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const sourceIds = z.array(z.string());
const symbol = z.string().refine(isSymbol, "Invalid symbol");
/** Model and web text ends up in links, so only http(s) addresses get in. */
const httpUrl = z.string().regex(/^https?:\/\//i);
const point = z.object({ title: z.string(), text: z.string(), basedOn: z.array(z.string()) });

export const CompanyInput = z.object({
  symbol,
  exchange: z.enum(["NSE", "BSE"]),
  name: z.string(),
  sector: z.string().nullable(),
  industry: z.string().nullable(),
  evidence: z.array(z.object({ id: z.string(), text: z.string() })),
  headlines: z.array(z.object({ title: z.string(), url: httpUrl, date: z.string() })),
  /** Rs crore, oldest first. Code answers the question on cash from these. */
  cashYears: z.array(z.object({ year: z.string(), cash: z.number().nullable(), profit: z.number().nullable() })).optional(),
  /** Worked out by code; the last step only explains it. */
  valuation: z.object({
    label: z.enum(["underpriced", "fair", "overpriced", "disagree", "unknown"]),
    fair: z.number().nullable(),
    price: z.number(),
    summary: z.string(),
    views: z.array(z.object({ id: z.string(), text: z.string() })),
    assumes: z.string().nullable(),
  }).optional(),
});

export const RunInput = z.object({
  runId: z.string(),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  previousRunId: z.string().nullable(),
  instructions: z.string().max(500),
  questions: z.array(z.object({ id: z.string(), domain, text: z.string() })),
  companies: z.array(CompanyInput).min(1).max(10),
});

export const CompanyOutput = z.object({
  symbol,
  answers: z.array(z.object({ questionId: z.string(), score: points.nullable(), reason: z.string(), sourceIds })),
  objections: z.array(
    z.object({ id: z.string(), severity, questionId: z.string().nullable(), text: z.string(), sourceIds })
  ),
  redFlags: z.array(
    z.object({
      type: z.enum(["auditor", "fraud_action", "default_or_downgrade", "promoter_pledge"]),
      detail: z.string(),
      sourceIds,
      /** "alleged": a notice or probe, nothing decided. Missing on reports saved before 23 Dec 2026. */
      stage: z.enum(["alleged", "found"]).nullish(),
    })
  ),
  story: z.object({
    headline: point.nullable(),
    whyItCouldWork: point.nullable(),
    caseAgainst: point.nullable(),
    futureGrowth: point.nullable(),
    strengths: z.array(point),
    weaknesses: z.array(point),
    opportunities: z.array(point),
    threats: z.array(point),
    wouldChange: z.array(point),
  }),
  documents: z.array(
    z.object({
      kind: z.string(),
      title: z.string(),
      period: z.string().nullable(),
      status: z.enum(["used", "wrong_company", "wrong_period", "wrong_kind", "unreadable"]),
    })
  ),
  sources: z.array(z.object({ id: z.string(), url: httpUrl.nullable(), title: z.string() })),
  gaps: z.array(z.string()),
  /** Questions code answered. Missing on reports saved before 24 Dec 2026. */
  byCode: z.array(z.string()).optional(),
  removedByReview: z.number(),
  /** `label`, `fair` and `price` say which valuation it explains. Missing on reports saved before 25 Dec 2026. */
  valuationNote: z.object({ why: point, couldBeWrong: point, label: z.string(), fair: z.number().nullable(), price: z.number() }).nullish(),
  model: z.string(),
  usage: z.object({ inputTokens: z.number(), outputTokens: z.number(), searches: z.number() }),
});

export type Domain = z.infer<typeof domain>;
export type PickPoint = z.infer<typeof point>;
export type CompanyInput = z.infer<typeof CompanyInput>;
export type RunInput = z.infer<typeof RunInput>;
export type CompanyOutput = z.infer<typeof CompanyOutput>;
