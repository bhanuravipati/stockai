/** What the Python agents print to stderr as they go. Apart from run-agent.ts, because pages import this too. */
export const PROGRESS_PREFIX = "PROGRESS ";

/** A progress line about one of `steps`, or null for any other line. */
export function parseStepLine<Id extends string>(line: string, steps: readonly Id[]): { step: Id; state: "working" | "done" } | null {
  if (!line.startsWith(PROGRESS_PREFIX)) return null;
  try {
    const { step, state } = JSON.parse(line.slice(PROGRESS_PREFIX.length));
    return steps.includes(step) && (state === "working" || state === "done") ? { step, state } : null;
  } catch {
    return null;
  }
}
