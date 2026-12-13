/** Does the same company get the same answer twice? */
import type { Verdict } from "./types";

const MAX_SPREAD = 10;

export function stability(runs: { verdict: Verdict; score: number | null }[]) {
  const sameVerdict = new Set(runs.map((r) => r.verdict)).size === 1;
  const scores = runs.flatMap((r) => (r.score === null ? [] : [r.score]));
  const spread = scores.length ? Math.max(...scores) - Math.min(...scores) : null;
  return { sameVerdict, spread, passed: sameVerdict && spread !== null && spread <= MAX_SPREAD };
}
