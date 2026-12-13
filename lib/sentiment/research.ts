/**
 * AI research for the macro, edge and execution pillars, done by the Python agent
 * in agents/sentiment. It gets the company as JSON on stdin and answers on stdout.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { z } from "zod";
import { parseProgress, PROGRESS_PREFIX, type OnProgress } from "./progress";
import { PILLARS } from "./questions";
import type { PillarId, ResearchInput, ResearchResult } from "./types";

const TIMEOUT_MS = 20 * 60 * 1000;

export type Spawn = (
  stdin: string,
  onStderrLine?: (line: string) => void
) => Promise<{ code: number; stdout: string; stderr: string }>;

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

const runAgent: Spawn = (stdin, onStderrLine) =>
  new Promise((resolve, reject) => {
    const cwd = path.join(process.cwd(), "agents", "sentiment");
    const python = path.join(cwd, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
    const child = spawn(python, ["-m", "sentiment_agent"], {
      cwd,
      env: { ...process.env, PYTHONUTF8: "1" },
      timeout: TIMEOUT_MS,
    });
    let stdout = "";
    let stderr = "";
    let partial = "";
    child.stdout.setEncoding("utf8").on("data", (text) => (stdout += text));
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      stderr += text;
      const lines = (partial + text).split(/\r?\n/);
      partial = lines.pop() ?? "";
      lines.forEach((line) => onStderrLine?.(line));
    });
    child.on("error", (error) =>
      reject(new Error(`Could not start the research agent (${error.message}). Set up agents/sentiment/.venv first.`))
    );
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
    child.stdin.end(stdin);
  });

export async function runPythonResearch(
  input: ResearchInput,
  { run = runAgent, onProgress }: { run?: Spawn; onProgress?: OnProgress } = {}
): Promise<ResearchResult> {
  const { code, stdout, stderr } = await run(JSON.stringify(input), (line) => {
    const progress = parseProgress(line);
    if (progress) onProgress?.(progress.step, progress.state);
  });
  if (code !== 0) {
    const message = stderr
      .split(/\r?\n/)
      .filter((line) => !line.startsWith(PROGRESS_PREFIX))
      .join("\n")
      .trim();
    throw new Error(message.slice(-2000) || `The research agent stopped with code ${code}.`);
  }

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
