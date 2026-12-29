/** Analyses running inside this server. One at a time; lost if the server restarts. */
import { STEP_IDS, type StepId, type StepState } from "./progress";

export interface Job<Id extends string = StepId> {
  symbol: string;
  state: "running" | "done" | "failed";
  steps: Record<Id, StepState>;
  error?: string;
  startedAt: string;
}

export function createJobs<Id extends string>(stepIds: readonly Id[]) {
  const jobs = new Map<string, Job<Id>>();

  return {
    start(symbol: string, work: (onProgress: (step: Id, state: StepState) => void) => Promise<void>): { job: Job<Id> } | { busy: string } {
      const running = [...jobs.values()].find((j) => j.state === "running");
      if (running) return { busy: running.symbol };

      const job: Job<Id> = {
        symbol: symbol.toUpperCase(),
        state: "running",
        steps: Object.fromEntries(stepIds.map((id) => [id, "waiting"])) as Job<Id>["steps"],
        startedAt: new Date().toISOString(),
      };
      jobs.set(job.symbol, job);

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
    get: (symbol: string): Job<Id> | null => jobs.get(symbol.toUpperCase()) ?? null,
  };
}

const globalForJobs = globalThis as unknown as { sentimentJobs?: ReturnType<typeof createJobs<StepId>> };
/** Kept on globalThis so a dev-server reload does not forget a paid run. */
export const jobs = (globalForJobs.sentimentJobs ??= createJobs(STEP_IDS));
