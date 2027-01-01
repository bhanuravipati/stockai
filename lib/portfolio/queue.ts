/** Health checks running inside this server, a few at a time. Lost if the server restarts; saved reports are not. */
import type { Owner } from "@/lib/accounts/space";
import { HEALTH_STEPS, type HealthJob, type HealthStep, type StepState } from "./progress";

export type HealthWork = (onProgress: (step: HealthStep, state: StepState) => void) => Promise<void>;

export function createQueue(limit: number) {
  const jobs = new Map<string, HealthJob>();
  const waiting: { job: HealthJob; work: HealthWork }[] = [];
  const key = (symbol: string, owner: Owner) => `${owner ?? ""} ${symbol}`;
  let running = 0;

  function next() {
    while (running < limit && waiting.length) {
      const { job, work } = waiting.shift()!;
      running++;
      job.state = "running";
      const finish = (state: "done" | "failed") => {
        for (const id of HEALTH_STEPS) if (job.steps[id] === "working") job.steps[id] = state;
        job.state = state;
        running--;
        next();
      };
      // Deliberately not awaited: the page asks how it is going.
      Promise.resolve()
        .then(() => work((step, state) => (job.steps[step] = state)))
        .then(
          () => finish("done"),
          (error) => {
            console.error(`[portfolio] ${job.symbol} failed:`, error);
            job.error = error instanceof Error ? error.message : String(error);
            finish("failed");
          }
        );
    }
  }

  return {
    /** Adds a check, unless this company is already queued or running: a second click must not pay twice. */
    add(symbol: string, work: HealthWork, owner: Owner = null): boolean {
      const current = jobs.get(key(symbol, owner));
      if (current?.state === "queued" || current?.state === "running") return false;
      const steps = Object.fromEntries(HEALTH_STEPS.map((id) => [id, "waiting"])) as HealthJob["steps"];
      const job: HealthJob = { symbol, state: "queued", steps };
      jobs.set(key(symbol, owner), job);
      waiting.push({ job, work });
      next();
      return true;
    },
    get: (symbol: string, owner: Owner = null): HealthJob | null => jobs.get(key(symbol, owner)) ?? null,
  };
}
