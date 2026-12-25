import { z } from "zod";

export type Points = -2 | -1 | 0 | 1 | 2;
export type Sentiment = "very_bullish" | "bullish" | "neutral" | "bearish" | "very_bearish" | "not_enough_data";
export type Confidence = "high" | "medium" | "low";

const points = z.union([z.literal(-2), z.literal(-1), z.literal(0), z.literal(1), z.literal(2)]);
const sourceIds = z.array(z.string());
const segmentId = z.enum(["news", "future", "macro", "industry", "peers", "fundamentals"]);
/** Model and web text ends up in links, so only http(s) addresses get in. */
const source = z.object({ id: z.string(), url: z.string().regex(/^https?:\/\//i), title: z.string() });

/** One answered question or measured signal. A null score means it was not settled. */
const item = z.object({
  id: z.string(),
  segment: segmentId,
  label: z.string(),
  text: z.string(),
  score: points.nullable(),
  sourceIds,
  /** Set when it cannot apply to this company (debt at a bank), so it is not counted as missing. */
  notApplicable: z.boolean().optional(),
});
const event = z.object({ id: z.string(), segment: segmentId, date: z.string().nullable(), text: z.string(), impact: points, sourceIds });
const redFlag = z.object({
  type: z.enum(["auditor", "fraud_action", "default_or_downgrade", "promoter_pledge"]),
  detail: z.string(),
  sourceIds,
});
/** A sentence the lead agent wrote, and the evidence it rests on. */
const point = z.object({ title: z.string(), text: z.string(), basedOn: z.array(z.string()) });
const narrative = z.object({
  headline: point.nullable(),
  past: point.nullable(),
  now: point.nullable(),
  next: point.nullable(),
  drivers: z.array(point),
  risks: z.array(point),
  watch: z.array(point),
});
const usage = z.object({ inputTokens: z.number(), outputTokens: z.number(), searches: z.number() });

/** What `python -m sentiment_agent.health` prints. */
export const AgentOutput = z.object({
  answers: z.array(z.object({ questionId: z.string(), score: points.nullable(), reason: z.string(), sourceIds })),
  events: z.array(event),
  redFlags: z.array(redFlag),
  narrative,
  sources: z.array(source),
  gaps: z.array(z.string()),
  removedByReview: z.number(),
  model: z.string(),
  usage,
});

const num = z.number().nullable();
const fiscalYear = z.object({ year: z.string(), sales: num, profit: num, eps: num, roe: num, roce: num });
const calendarYear = z.object({ year: z.string(), partial: z.boolean(), marketCap: num, volume: num, stock: num, nifty: num });
const againstNifty = z.object({ years: z.number(), stock: z.number(), nifty: z.number() });
const peerRow = z.object({
  symbol: z.string(), name: z.string(), isCurrent: z.boolean(),
  roe: num, roce: num, salesGrowth: num, epsGrowth: num, expectedEps: num, shareReturn: num,
});

/** Figures worked out by code from Yahoo. Rates are fractions; money is rupees. */
export const Figures = z.object({
  fiscal: z.array(fiscalYear),
  calendar: z.array(calendarYear),
  againstNifty: z.array(againstNifty),
  peers: z.array(peerRow),
});

export const HealthReport = z.object({
  symbol: z.string(),
  companyName: z.string(),
  exchange: z.string(),
  sector: z.string().nullable(),
  industry: z.string().nullable(),
  createdAt: z.string(),
  price: num,
  marketCap: num,
  health: z.number().nullable(),
  sentiment: z.enum(["very_bullish", "bullish", "neutral", "bearish", "very_bearish", "not_enough_data"]),
  confidence: z.enum(["high", "medium", "low"]),
  cappedByRedFlag: z.boolean(),
  nowScore: num,
  recordScore: num,
  segments: z.array(z.object({ id: segmentId, score: num, answered: z.number(), total: z.number(), items: z.array(item) })),
  events: z.array(event),
  redFlags: z.array(redFlag),
  narrative,
  figures: Figures,
  sources: z.array(source),
  gaps: z.array(z.string()),
  removedByReview: z.number(),
  model: z.string(),
  usage,
});

export type Item = z.infer<typeof item>;
export type HealthEvent = z.infer<typeof event>;
export type RedFlag = z.infer<typeof redFlag>;
export type Point = z.infer<typeof point>;
export type Narrative = z.infer<typeof narrative>;
export type AgentOutput = z.infer<typeof AgentOutput>;
export type FiscalYear = z.infer<typeof fiscalYear>;
export type CalendarYear = z.infer<typeof calendarYear>;
export type PeerRow = z.infer<typeof peerRow>;
export type Figures = z.infer<typeof Figures>;
export type HealthReport = z.infer<typeof HealthReport>;
export type Source = z.infer<typeof source>;
