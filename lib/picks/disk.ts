import { readFile } from "node:fs/promises";
import path from "node:path";
import { isSymbol } from "@/lib/portfolio/symbols";
import { evidenceLabels } from "./labels";
import { COMPANY_STEPS, type RunCompany, type RunView } from "./run-view";
import type { Assessment } from "./score-types";
import { CompanyOutput, RunInput } from "./types";

const RUN_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export interface CompanyResearchView {
  name: string;
  industry: string | null;
  questions: RunInput["questions"];
  /** Plain names for the ids in each point's `basedOn`. */
  labels: Record<string, string>;
  output: CompanyOutput;
  /** Score and prices. Null for sample data and for runs made without the web app. */
  assessment: Assessment | null;
}

export const runsRoot = (env: Record<string, string | undefined> = process.env): string =>
  path.resolve(process.cwd(), env.PICKS_RUNS_DIR || "agents/picks/runs");

/** A run kept in the database answers from there alone, so a report deleted from it does not come back from the files it was made from. */
export const livesOnDisk = (run: { sample: boolean } | null | undefined): boolean => !run || run.sample;

export const isRunId = (id: unknown): id is string =>
  typeof id === "string" && RUN_ID_RE.test(id);

export function safeJoin(root: string, ...parts: string[]): string | null {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, ...parts);
  const rel = path.relative(resolvedRoot, resolved);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return resolved;
}

export async function readJson(filePath: string): Promise<{ ok: true; data: unknown } | { ok: false; missing: boolean }> {
  try {
    const text = await readFile(filePath, "utf8");
    return { ok: true, data: JSON.parse(text) };
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    return { ok: false, missing };
  }
}

export async function readRunInput(root: string, id: string): Promise<RunInput | null> {
  if (!isRunId(id)) return null;
  const inputPath = safeJoin(root, id, "input.json");
  if (!inputPath) return null;
  const raw = await readJson(inputPath);
  if (!raw.ok) return null;
  const parsed = RunInput.safeParse(raw.data);
  return parsed.success ? parsed.data : null;
}

export async function readRunFromDisk(root: string, id: string): Promise<RunView | null> {
  const input = await readRunInput(root, id);
  if (!input) return null;

  const companies: RunCompany[] = [];
  const models: string[] = [];
  let allDone = true;

  for (const company of input.companies) {
    const outputPath = safeJoin(root, id, company.symbol, "output.json");
    if (!outputPath || !isSymbol(company.symbol)) {
      allDone = false;
      companies.push({
        symbol: company.symbol,
        name: company.name,
        industry: company.industry,
        state: "failed",
        step: "output",
        done: [],
        error: "Invalid company symbol.",
        reused: false,
        judgement: null,
      });
      continue;
    }

    const raw = await readJson(outputPath);
    if (!raw.ok) {
      allDone = false;
      companies.push({
        symbol: company.symbol,
        name: company.name,
        industry: company.industry,
        state: raw.missing ? "waiting" : "failed",
        step: raw.missing ? null : "output",
        done: [],
        error: raw.missing ? null : "Saved output could not be read.",
        reused: false,
        judgement: null,
      });
      continue;
    }

    const parsed = CompanyOutput.safeParse(raw.data);
    if (!parsed.success || parsed.data.symbol !== company.symbol) {
      allDone = false;
      companies.push({
        symbol: company.symbol,
        name: company.name,
        industry: company.industry,
        state: "failed",
        step: "output",
        done: [],
        error: "Saved output did not match the expected format.",
        reused: false,
        judgement: null,
      });
      continue;
    }

    models.push(parsed.data.model);
    companies.push({
      symbol: company.symbol,
      name: company.name,
      industry: company.industry,
      state: "done",
      step: null,
      done: [...COMPANY_STEPS],
      error: null,
      reused: false,
      judgement: null,
    });
  }

  return {
    id,
    status: allDone ? "done" : "stopped",
    sample: models.length > 0 && models.every((m) => m === "sample"),
    briefs: allDone ? "done" : "waiting",
    companies,
    error: allDone ? null : "The server restarted before this run finished.",
    canResume: false,
    canRetry: false,
  };
}

export async function readCompanyOutput(
  root: string,
  id: string,
  symbol: string
): Promise<CompanyResearchView | null> {
  if (!isRunId(id) || !isSymbol(symbol)) return null;
  const input = await readRunInput(root, id);
  if (!input) return null;

  const company = input.companies.find((c) => c.symbol === symbol);
  if (!company) return null;

  const outputPath = safeJoin(root, id, symbol, "output.json");
  if (!outputPath) return null;

  const raw = await readJson(outputPath);
  if (!raw.ok) return null;

  const parsed = CompanyOutput.safeParse(raw.data);
  if (!parsed.success || parsed.data.symbol !== symbol) return null;

  return {
    name: company.name,
    industry: company.industry,
    questions: input.questions,
    labels: evidenceLabels(company.evidence, input.questions, parsed.data),
    output: parsed.data,
    assessment: null,
  };
}
