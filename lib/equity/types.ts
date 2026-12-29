/** The research agent's report as it arrives over the wire (camelCase of agents/equity/equity_agent/schemas). */
import { z } from "zod";
import { isSafeSource } from "./view";

const citation = z.object({ filePath: z.string(), sectionId: z.string(), excerpt: z.string() }).strict();
const citations = z.array(citation).min(1);
const claim = z.object({ text: z.string(), citations }).strict();
const confidence = z.enum(["high", "medium", "low"]);
const domain = z.enum(["fundamentals", "macro", "industry", "sentiment"]);

const metric = z
  .object({
    name: z.string(),
    value: z.number(),
    unit: z.string(),
    period: z.string(),
    formulaUsed: z.string(),
    citation,
    inputCitations: z.array(citation).default([]),
    basis: z.enum(["consolidated", "standalone", "not_stated", "not_applicable"]),
    entity: z.string().nullish(),
  })
  .strict();

const driver = z
  .object({ name: z.string(), direction: z.enum(["tailwind", "neutral", "headwind"]), transmission: z.string(), citations })
  .strict();

const guidance = z
  .object({ statement: z.string(), period: z.string(), speaker: z.string(), quarter: z.string(), citations })
  .strict();

const contradiction = z
  .object({ between: z.array(domain), description: z.string(), resolved: z.boolean(), resolution: z.string() })
  .strict();

const source = z
  .object({
    filePath: z.string().regex(/^\/docs\//),
    sectionId: z.string(),
    title: z.string(),
    url: z.string().refine(isSafeSource, "not an http link or a local document").nullish(),
    period: z.string().nullish(),
  })
  .strict();

const signal = z
  .object({
    label: z.string(),
    value: z.string(),
    comparedWith: z.string().default(""),
    points: z.number().int().min(0).max(100),
    by: z.enum(["rule", "ai"]).default("rule"),
    citations,
  })
  .strict();

const category = z
  .object({
    id: z.enum(["valuation", "fundamentals", "growth", "resilience", "management", "shareholding", "products", "economy", "analysts"]),
    label: z.string(),
    weight: z.number(),
    score: z.number().int().min(0).max(100).nullable().default(null),
    signals: z.array(signal).default([]),
    missing: z.array(z.string()).default([]),
  })
  .strict();

const score = z
  .object({
    overall: z.number().int().min(0).max(100).nullable().default(null),
    band: z.enum(["closer_look", "mixed", "be_careful", "not_enough_data"]),
    evidence: z.enum(["strong", "partial", "thin"]),
    coverage: z.number(),
    categories: z.array(category),
    warnings: z.array(z.object({ text: z.string(), cap: z.number(), citations }).strict()).default([]),
    notes: z.array(z.string()).default([]),
  })
  .strict();

const industryOutlook = z
  .object({
    industry: z.string(),
    outlook: z.enum(["positive", "neutral", "negative", "not_clear"]),
    cycleStage: z.enum(["recovery", "expansion", "peak", "slowdown", "not_clear"]),
    summary: z.array(claim),
    demand: z.array(claim),
    regulation: z.array(claim),
    competition: z.array(claim),
    peerTrends: z.array(claim),
    drivers: z.array(driver),
    gaps: z.array(z.string()),
  })
  .strict();

export const EquityReportSchema = z
  .object({
    stance: z.enum(["bullish", "neutral", "bearish"]),
    confidence,
    executiveSummary: z.array(claim),
    thesisFor: z.array(claim),
    thesisAgainst: z.array(claim),
    whatWouldChange: z.array(z.string()),
    expectNext: z.array(claim).default([]),
    symbol: z.string(),
    companyName: z.string(),
    exchange: z.string(),
    asOf: z.string(),
    classification: z
      .object({
        sector: z.string(),
        industry: z.string(),
        companyType: z.enum(["lender", "insurer", "general"]),
        family: z.string(),
        reason: z.string(),
      })
      .strict(),
    metrics: z.array(metric),
    drivers: z.array(driver),
    guidance: z.array(guidance),
    contradictions: z.array(contradiction),
    notCovered: z.array(z.string()),
    sources: z.array(source),
    verificationStatus: z.enum(["verified", "partial"]),
    disclaimer: z.string(),
    model: z.string(),
    usage: z.record(z.string(), z.number()),
    industryOutlook: industryOutlook.nullable().default(null), // reports written before the industry analyst have none
    score: score.nullable().default(null), // reports written before there was a score have none
  })
  .strict();

export type EquityReport = z.infer<typeof EquityReportSchema>;
export type ResearchScore = z.infer<typeof score>;
export type IndustryOutlook = z.infer<typeof industryOutlook>;
export type ScoreCategory = ResearchScore["categories"][number];
export type Citation = z.infer<typeof citation>;

/** Checks the agent's JSON; the message names the first thing wrong. */
export function parseEquityReport(json: unknown): EquityReport {
  const parsed = EquityReportSchema.safeParse(json);
  if (parsed.success) return parsed.data;
  const first = parsed.error.issues[0];
  throw new Error(`The research report is not valid: ${first.path.join(".")}: ${first.message}`);
}
