/** Analyses running inside this server. One at a time; lost if the server restarts. */
import { STEP_IDS, type OnProgress, type StepId, type StepState } from "./progress";

export interface Job {
  symbol: string;
  state: "running" | "done" | "failed";
  steps: Record<StepId, StepState>;
  error?: string;
  startedAt: string;
}

export function createJobs() {
  const jobs = new Map<string, Job>();

  return {
    start(symbol: string, work: (onProgress: OnProgress) => Promise<void>): { job: Job } | { busy: string } {
      const running = [...jobs.values()].find((j) => j.state === "running");
      if (running) return { busy: running.symbol };

      const job: Job = {
        symbol: symbol.toUpperCase(),
        state: "running",
        steps: Object.fromEntries(STEP_IDS.map((id) => [id, "waiting"])) as Job["steps"],
        startedAt: new Date().toISOString(),
      };
      jobs.set(job.symbol, job);

      const finish = (state: "done" | "failed") => {
        for (const id of STEP_IDS) if (job.steps[id] === "working") job.steps[id] = state;
        job.state = state;
      };
      // Deliberately not awaited: the page asks how it is going.
      work((step, state) => (job.steps[step] = state)).then(
        () => finish("done"),
        (error) => {
          console.error(`[sentiment] ${job.symbol} failed:`, error);
          job.error = error instanceof Error ? error.message : String(error);
          finish("failed");
        }
      );
      return { job };
    },
    get: (symbol: string): Job | null => jobs.get(symbol.toUpperCase()) ?? null,
  };
}

const globalForJobs = globalThis as unknown as { sentimentJobs?: ReturnType<typeof createJobs> };
/** Kept on globalThis so a dev-server reload does not forget a paid run. */
export const jobs = (globalForJobs.sentimentJobs ??= createJobs());
