/** Analyses running inside this server. One at a time, the others in a queue; lost if the server restarts. */
import type { Owner } from "@/lib/accounts/space";
import { STEP_IDS, type StepId, type StepState } from "./progress";

export interface Job<Id extends string = StepId> {
  symbol: string;
  state: "queued" | "running" | "done" | "failed";
  steps: Record<Id, StepState>;
  error?: string;
  /** When it began, or joined the queue. */
  startedAt: string;
}

/** The credit has probably run out, so the rest would only fail too. */
const FAILURES_IN_A_ROW = 2;

export function createJobs<Id extends string>(stepIds: readonly Id[]) {
  type Work = (onProgress: (step: Id, state: StepState) => void) => Promise<void>;
  type Entry = { owner: Owner; job: Job<Id>; work: Work };
  const jobs = new Map<string, Entry>();
  const waiting: Entry[] = [];
  /** Failures in a row in each owner's queue. */
  const failures = new Map<Owner, number>();
  const key = (symbol: string, owner: Owner) => `${owner ?? ""} ${symbol.toUpperCase()}`;
  const running = () => [...jobs.values()].find((j) => j.job.state === "running");

  function enter(symbol: string, state: "queued" | "running", work: Work, owner: Owner): Entry {
    const job: Job<Id> = {
      symbol: symbol.toUpperCase(),
      state,
      steps: Object.fromEntries(stepIds.map((id) => [id, "waiting"])) as Job<Id>["steps"],
      startedAt: new Date().toISOString(),
    };
    const entry = { owner, job, work };
    jobs.set(key(symbol, owner), entry);
    return entry;
  }

  /** Takes this owner's waiting ones out of the queue. */
  function takeOut(owner: Owner): Entry[] {
    const mine = waiting.filter((e) => e.owner === owner);
    for (const entry of mine) waiting.splice(waiting.indexOf(entry), 1);
    return mine;
  }

  function run({ owner, job, work }: Entry) {
    job.state = "running";
    const finish = (state: "done" | "failed") => {
      for (const id of stepIds) if (job.steps[id] === "working") job.steps[id] = state;
      job.state = state;
      const inARow = state === "failed" ? (failures.get(owner) ?? 0) + 1 : 0;
      failures.set(owner, inARow);
      if (inARow >= FAILURES_IN_A_ROW) {
        for (const { job: left } of takeOut(owner)) Object.assign(left, { state: "failed", error: "Not started, because the two before it failed." });
      }
      const next = waiting.shift();
      if (next) run(next);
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
  }

  return {
    /** Starts now or not at all. `busy` names the company only to the owner of that run. */
    start(symbol: string, work: Work, owner: Owner = null): { job: Job<Id> } | { busy: string } {
      const other = running();
      if (other) return { busy: other.owner === owner ? other.job.symbol : "Another company" };
      failures.delete(owner);
      const entry = enter(symbol, "running", work, owner);
      run(entry);
      return { job: entry.job };
    },
    /** Starts when its turn comes. False when this company is already waiting or running: a second click must not pay twice. */
    add(symbol: string, work: Work, owner: Owner = null): boolean {
      const current = jobs.get(key(symbol, owner))?.job.state;
      if (current === "queued" || current === "running") return false;
      if (!waiting.some((e) => e.owner === owner)) failures.delete(owner);
      const entry = enter(symbol, "queued", work, owner);
      if (running()) waiting.push(entry);
      else run(entry);
      return true;
    },
    /** Drops the ones that have not begun, and says which. The one running goes on: it is already paid for. */
    stopWaiting(owner: Owner = null): string[] {
      const dropped = takeOut(owner).map((e) => e.job.symbol);
      for (const symbol of dropped) jobs.delete(key(symbol, owner));
      return dropped;
    },
    get: (symbol: string, owner: Owner = null): Job<Id> | null => jobs.get(key(symbol, owner))?.job ?? null,
    all: (owner: Owner = null): Job<Id>[] => [...jobs.values()].filter((e) => e.owner === owner).map((e) => e.job),
  };
}

const globalForJobs = globalThis as unknown as { sentimentJobs?: ReturnType<typeof createJobs<StepId>> };
/** Kept on globalThis so a dev-server reload does not forget a paid run. */
export const jobs = (globalForJobs.sentimentJobs ??= createJobs(STEP_IDS));
