/** Analyses running inside this server. One at a time; lost if the server restarts. */
import type { Owner } from "@/lib/accounts/space";
import { STEP_IDS, type StepId, type StepState } from "./progress";

export interface Job<Id extends string = StepId> {
  symbol: string;
  state: "running" | "done" | "failed";
  steps: Record<Id, StepState>;
  error?: string;
  startedAt: string;
}

export function createJobs<Id extends string>(stepIds: readonly Id[]) {
  const jobs = new Map<string, { owner: Owner; job: Job<Id> }>();
  const key = (symbol: string, owner: Owner) => `${owner ?? ""} ${symbol.toUpperCase()}`;

  return {
    /** `busy` names the company only to the owner of that run. */
    start(symbol: string, work: (onProgress: (step: Id, state: StepState) => void) => Promise<void>, owner: Owner = null): { job: Job<Id> } | { busy: string } {
      const running = [...jobs.values()].find((j) => j.job.state === "running");
      if (running) return { busy: running.owner === owner ? running.job.symbol : "Another company" };

      const job: Job<Id> = {
        symbol: symbol.toUpperCase(),
        state: "running",
        steps: Object.fromEntries(stepIds.map((id) => [id, "waiting"])) as Job<Id>["steps"],
        startedAt: new Date().toISOString(),
      };
      jobs.set(key(symbol, owner), { owner, job });

      const finish = (state: "done" | "failed") => {
        for (const id of stepIds) if (job.steps[id] === "working") job.steps[id] = state;
        job.state = state;
      };
      // Deliberately not awaited: the page asks how it is going.
      work((step, state) => (job.steps[step] = state)).then(
        () => finish("done"),
        (error) => {
          console.error(`[agent] ${job.symbol} failed:`, error);
          job.error = error instanceof Error ? error.message : String(error);
          finish("failed");
        }
      );
      return { job };
    },
    get: (symbol: string, owner: Owner = null): Job<Id> | null => jobs.get(key(symbol, owner))?.job ?? null,
  };
}

const globalForJobs = globalThis as unknown as { sentimentJobs?: ReturnType<typeof createJobs<StepId>> };
/** Kept on globalThis so a dev-server reload does not forget a paid run. */
export const jobs = (globalForJobs.sentimentJobs ??= createJobs(STEP_IDS));
