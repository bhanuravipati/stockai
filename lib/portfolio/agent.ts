/** Runs the Python health agent: the company, questions and figures go in, checked findings come out. */
import { agentRunner, failure, type Spawn } from "@/lib/agents/run-agent";
import { parseHealthStep, type HealthStep, type StepState } from "./progress";
import type { AgentQuestion } from "./segments";
import { AgentOutput } from "./types";

export interface AgentInput {
  companyName: string;
  symbol: string;
  exchange: string;
  sector: string | null;
  industry: string | null;
  today: string;
  questions: AgentQuestion[];
  evidence: { id: string; text: string }[];
  headlines: { title: string; url: string; date: string }[];
}
export type OnProgress = (step: HealthStep, state: StepState) => void;

const runAgent = agentRunner("sentiment", "sentiment_agent.health", 20);

export async function runHealthAgent(input: AgentInput, onProgress?: OnProgress, run: Spawn = runAgent): Promise<AgentOutput> {
  const { code, stdout, stderr } = await run(JSON.stringify(input), (line) => {
    const progress = parseHealthStep(line);
    if (progress) onProgress?.(progress.step, progress.state);
  });
  if (code !== 0) throw new Error(failure(stderr, code));
  let json: unknown;
  try {
    json = JSON.parse(stdout);
  } catch {
    throw new Error("The health agent returned unreadable output.");
  }
  const parsed = AgentOutput.safeParse(json);
  if (!parsed.success) throw new Error(`The health agent returned unreadable output: ${parsed.error.message}`);
  return parsed.data;
}
