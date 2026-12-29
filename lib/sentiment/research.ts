/**
 * AI research for the macro, edge and execution pillars, done by the Python agent
 * in agents/sentiment. It gets the company as JSON on stdin and answers on stdout.
 */
import { z } from "zod";
import { agentRunner, failure, type Spawn } from "@/lib/agents/run-agent";
import { parseProgress, type OnProgress } from "./progress";
import { PILLARS } from "./questions";
import type { PillarId, ResearchInput, ResearchResult } from "./types";

const sourceIds = z.array(z.string());
const nullableBoolean = z.boolean().nullable();
const source = z.object({ id: z.string(), url: z.string().regex(/^https?:\/\//i), title: z.string() });
// Every area, taken from the catalogue so a new area cannot be rejected here again.
const PILLAR_IDS = PILLARS.map((p) => p.id) as [PillarId, ...PillarId[]];
const question = z.object({ id: z.string(), pillar: z.enum(PILLAR_IDS), text: z.string() });

const Profile = z.object({
  symbol: z.string(),
  name: z.string(),
  exchange: z.string(),
  sector: z.string().nullable(),
  industry: z.string().nullable(),
  marketCap: z.number().nullable(),
  size: z.enum(["large", "mid", "small"]).nullable(),
  businessSummary: z.object({ text: z.string(), sourceIds }),
  revenueSources: z.array(z.object({ name: z.string(), detail: z.string(), sourceIds })),
  isLender: nullableBoolean,
  isInsurer: nullableBoolean,
  governmentOwned: nullableBoolean,
  exportHeavy: nullableBoolean,
  cyclical: nullableBoolean,
  recentlyListed: nullableBoolean,
  sources: z.array(source),
});

const Plan = z.object({
  packs: z.array(z.enum(["lender", "it_services", "pharma", "government"])),
  added: z.array(question),
  notApplicable: z.array(z.object({ questionId: z.string(), reason: z.string() })),
  rejected: z.array(z.object({ what: z.string(), reason: z.string() })),
});

const Output = z.object({
  answers: z.array(
    z.object({
      questionId: z.string(),
      score: z.union([z.literal(-2), z.literal(-1), z.literal(0), z.literal(1), z.literal(2)]).nullable(),
      reason: z.string(),
      sourceIds,
    })
  ),
  redFlags: z.array(
    z.object({
      type: z.enum(["auditor", "fraud_action", "default_or_downgrade", "promoter_pledge"]),
      detail: z.string(),
      sourceIds,
    })
  ),
  changeTriggers: z.array(z.string()),
  sources: z.array(source),
  profile: Profile,
  questionPlan: Plan,
  questions: z.array(question),
  removedByReview: z.number(),
  trimmedByReview: z.array(z.string()).default([]),
  model: z.string(),
  usage: z.object({ inputTokens: z.number(), outputTokens: z.number(), searches: z.number() }),
  trace: z.record(z.string(), z.unknown()).optional(),
});

const runAgent = agentRunner("sentiment", "sentiment_agent", 20);

export async function runPythonResearch(
  input: ResearchInput,
  { run = runAgent, onProgress }: { run?: Spawn; onProgress?: OnProgress } = {}
): Promise<ResearchResult> {
  const { code, stdout, stderr } = await run(JSON.stringify(input), (line) => {
    const progress = parseProgress(line);
    if (progress) onProgress?.(progress.step, progress.state);
  });
  if (code !== 0) throw new Error(failure(stderr, code));

  let json: unknown;
  try {
    json = JSON.parse(stdout);
  } catch {
    throw new Error("The research agent returned unreadable output.");
  }
  const parsed = Output.safeParse(json);
  if (!parsed.success) throw new Error(`The research agent returned unreadable output: ${parsed.error.message}`);
  return parsed.data;
}
