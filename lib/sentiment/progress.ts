import { parseStepLine } from "@/lib/agents/progress";

/** The steps a run goes through, as the page shows them. */
export const STEP_IDS = ["company", "numbers", "outlook", "strengths", "management", "valuation", "verdict"] as const;

export type StepId = (typeof STEP_IDS)[number];
export type StepState = "waiting" | "working" | "done" | "failed";
export type OnProgress = (step: StepId, state: StepState) => void;

/** A progress line from the research agent, or null for any other line. */
export const parseProgress = (line: string) => parseStepLine(line, STEP_IDS);

/** A step's state; a job started before the step existed has no entry for it, so it reads as waiting. */
export function stepState(steps: Partial<Record<StepId, StepState>>, id: StepId): StepState {
  return steps[id] ?? "waiting";
}
