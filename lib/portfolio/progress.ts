import { parseStepLine } from "@/lib/agents/progress";

/** The steps of one health check, as the agent names them and the page shows them. */
export const HEALTH_STEPS = ["figures", "news", "future", "macro", "industry", "review", "report"] as const;
export type HealthStep = (typeof HEALTH_STEPS)[number];
export type StepState = "waiting" | "working" | "done" | "failed";

export interface HealthJob {
  symbol: string;
  state: "queued" | "running" | "done" | "failed";
  steps: Record<HealthStep, StepState>;
  error?: string;
}

export const parseHealthStep = (line: string) => parseStepLine(line, HEALTH_STEPS);
