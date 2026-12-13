/** The steps a run goes through, as the page shows them. */
export const STEP_IDS = ["company", "numbers", "outlook", "strengths", "management", "valuation", "verdict"] as const;

export type StepId = (typeof STEP_IDS)[number];
export type StepState = "waiting" | "working" | "done" | "failed";
export type OnProgress = (step: StepId, state: StepState) => void;

export const PROGRESS_PREFIX = "PROGRESS ";

/** A progress line from the research agent, or null for any other line. */
export function parseProgress(line: string): { step: StepId; state: StepState } | null {
  if (!line.startsWith(PROGRESS_PREFIX)) return null;
  try {
    const { step, state } = JSON.parse(line.slice(PROGRESS_PREFIX.length));
    const known = STEP_IDS.includes(step) && (state === "working" || state === "done");
    return known ? { step, state } : null;
  } catch {
    return null;
  }
}

/** A step's state; a job started before the step existed has no entry for it, so it reads as waiting. */
export function stepState(steps: Partial<Record<StepId, StepState>>, id: StepId): StepState {
  return steps[id] ?? "waiting";
}
