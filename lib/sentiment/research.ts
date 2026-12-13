/**
 * AI research for the macro, edge and execution pillars, done by the Python agent
 * in agents/sentiment. It gets the company as JSON on stdin and answers on stdout.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { z } from "zod";
import type { ResearchInput, ResearchResult } from "./types";

const TIMEOUT_MS = 20 * 60 * 1000;

export type Spawn = (stdin: string) => Promise<{ code: number; stdout: string; stderr: string }>;

const sourceIds = z.array(z.string());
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
  sources: z.array(z.object({ id: z.string(), url: z.string().regex(/^https?:\/\//i), title: z.string() })),
  model: z.string(),
  usage: z.object({ inputTokens: z.number(), outputTokens: z.number(), searches: z.number() }),
  trace: z.record(z.string(), z.unknown()).optional(),
});

const runAgent: Spawn = (stdin) =>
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
    child.stdout.setEncoding("utf8").on("data", (text) => (stdout += text));
    child.stderr.setEncoding("utf8").on("data", (text) => (stderr += text));
    child.on("error", (error) =>
      reject(new Error(`Could not start the research agent (${error.message}). Set up agents/sentiment/.venv first.`))
    );
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
    child.stdin.end(stdin);
  });

export async function runPythonResearch(input: ResearchInput, run: Spawn = runAgent): Promise<ResearchResult> {
  const { code, stdout, stderr } = await run(JSON.stringify(input));
  if (code !== 0) throw new Error(stderr.trim().slice(-2000) || `The research agent stopped with code ${code}.`);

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
