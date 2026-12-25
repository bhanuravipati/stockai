import { PROGRESS_PREFIX } from "@/lib/agents/progress";

export const PICK_STEPS = [
  "briefs",
  "documents",
  "team",
  "challenge",
  "check",
  "write",
  "value",
  "output",
] as const;

export type PickStep = (typeof PICK_STEPS)[number];
export type PickStepState = "working" | "done" | "failed";

export interface PickProgress {
  company: string | null;
  step: PickStep;
  state: PickStepState;
  error?: string;
}

const VALID_STEPS: ReadonlySet<string> = new Set(PICK_STEPS);

/** Parses one `PROGRESS {...}` stderr line from `python -m picks_agent`. Never throws. */
export function parsePickLine(line: string): PickProgress | null {
  if (!line.startsWith(PROGRESS_PREFIX)) return null;
  try {
    const parsed: unknown = JSON.parse(line.slice(PROGRESS_PREFIX.length));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;

    const { company, step, state, error } = parsed as Record<string, unknown>;
    if (typeof step !== "string" || !VALID_STEPS.has(step)) return null;
    if (state !== "working" && state !== "done" && state !== "failed") return null;

    let normalizedCompany: string | null;
    if (company === undefined || company === null) {
      if (step !== "briefs") return null;
      normalizedCompany = null;
    } else if (typeof company === "string" && company.length > 0) {
      normalizedCompany = company;
    } else {
      return null;
    }

    if (error !== undefined && error !== null && typeof error !== "string") return null;

    const result: PickProgress = {
      company: normalizedCompany,
      step: step as PickStep,
      state,
    };
    if (typeof error === "string" && error.length > 0) result.error = error;
    return result;
  } catch {
    return null;
  }
}
