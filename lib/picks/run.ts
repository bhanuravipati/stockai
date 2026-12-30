/**
 * Research runs, one at a time. No database or Yahoo imports: everything outside arrives through `RunDeps`.
 * A running run lives in memory and is saved at every change, so a restarted server can carry it on.
 */
import { randomUUID } from "node:crypto";
import type { Owner, Space } from "@/lib/accounts/space";
import { failure, type Spawn } from "@/lib/agents/run-agent";
import { needsAnnualReport } from "./document-slots";
import { parsePickLine, parsePickLog, type PickLog, type PickProgress } from "./progress";
import { COMPANY_STEPS, STEP_LABELS, type RunCompany, type RunFunnel, type RunView } from "./run-view";
import type { Judgement, PriceFacts, RiskFacts, ScoredItem, ValuationFacts } from "./score-types";
import type { CompanyInput, CompanyOutput, RunInput, Technicals } from "./types";

export interface StartCompany {
  symbol: string;
  exchange: "NSE" | "BSE";
  name: string;
  sector: string | null;
  industry: string | null;
}

/** Everything code works out about one company before any AI is used. */
export interface Prepared {
  input: CompanyInput;
  record: ScoredItem[];
  priceFacts: PriceFacts;
  analyst: { mean: number | null; count: number | null };
  technicals: Technicals | null;
  risk: RiskFacts;
  price: number;
  nifty: number | null;
  pricedAt: Date;
  valuation: ValuationFacts;
}

export type RunMode = "sample" | "research";

export interface SavedRun extends Space {
  id: string;
  instructions: string;
  previousRunId: string | null;
  companies: StartCompany[];
  /** What each company's research may be reused for, fixed before the agent reads anything. */
  keys: Record<string, string>;
  view: Omit<RunView, "canResume" | "canRetry">;
}

export interface RunStore {
  save(run: SavedRun): Promise<void>;
  load(id: string): Promise<SavedRun | null>;
  /** Stands for the owner, the instructions and the owner's own documents as they are now, so research is never reused for another. */
  researchKey(company: StartCompany, instructions: string, owner: Owner): Promise<string>;
  /** Paid research young enough to use again, or null. */
  freshResearch(company: StartCompany, key: string): Promise<{ output: CompanyOutput; researchedAt: Date } | null>;
  /** Returns when the research counts as done. */
  saveResearch(company: StartCompany, key: string, output: CompanyOutput): Promise<Date>;
  saveReport(run: SavedRun, company: StartCompany, prepared: Prepared, output: CompanyOutput, from: { researchedAt: Date; reused: boolean }): Promise<Judgement>;
}

export interface RunDeps {
  spawn(mode: RunMode, owner: Owner): Spawn;
  today(): string;
  questions: RunInput["questions"];
  /** Whether the person has added one. */
  hasAnnualReport(symbol: string, owner: Owner): Promise<boolean>;
  /** Null when Yahoo has no price for the company. */
  prepare(company: StartCompany): Promise<Prepared | null>;
  /** The agent's finished file for one company, or null when there is none it can trust. */
  readOutput(runId: string, symbol: string): Promise<CompanyOutput | null>;
  store: RunStore;
  /** The monthly limit. `take` throws when it is reached; a company already taken for this run is not taken again. */
  usage: { take(run: SavedRun, symbols: string[]): Promise<void>; giveBack(run: SavedRun, symbols: string[]): Promise<void> };
}

type Started = { id: string } | { busy: string };
const AT_ONCE = 3;
const message = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

async function eachOf<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
  }));
}

const LOG_KEPT = 500;

function note(view: SavedRun["view"], line: PickLog): void {
  const log = (view.log ??= []);
  log.push({ ...line, n: (log.at(-1)?.n ?? 0) + 1, at: new Date().toISOString() });
  if (log.length > LOG_KEPT) log.shift();
  const counts = (view.counts ??= {});
  counts[line.kind] = (counts[line.kind] ?? 0) + 1;
}

/** Takes in one line from the agent. Log lines only add to the log; the rest move the run along. */
function hear(view: SavedRun["view"], text: string): PickProgress | null {
  const said = parsePickLog(text);
  if (said) {
    note(view, said);
    return null;
  }
  const line = parsePickLine(text);
  if (line) apply(view, line);
  return line;
}

/** Moves a view along. "output done" is left to the caller, who still has the result to save. */
function apply(view: SavedRun["view"], line: PickProgress): void {
  if (line.step === "briefs") {
    if (line.state !== "failed") {
      view.briefs = line.state;
      note(view, { company: null, step: "briefs", kind: line.state === "done" ? "done" : "step", text: line.state === "done" ? "Economy and industry background ready" : "Reading up on the economy and the industry" });
    }
    return;
  }
  const company = view.companies.find((c) => c.symbol === line.company);
  if (!company || company.state === "done" || company.state === "failed") return;
  if (line.state === "failed") fail(view, company, line.error ?? "This company failed.");
  else if (line.step === "output") company.done = [...COMPANY_STEPS];
  else {
    company.state = "working";
    company.step = line.step;
    if (line.state === "done" && !company.done.includes(line.step)) company.done.push(line.step);
    note(view, { company: company.symbol, step: line.step, kind: line.state === "done" ? "done" : "step", text: `${STEP_LABELS[line.step]} ${line.state === "done" ? "finished" : "started"}` });
  }
}

function fail(view: SavedRun["view"], company: RunCompany, error: string) {
  company.state = "failed";
  company.error = error;
  note(view, { company: company.symbol, step: company.step ?? "documents", kind: "fail", text: error });
}

function finish(company: RunCompany, judgement: Judgement | null, reused: boolean) {
  Object.assign(company, { state: "done", step: null, done: [...COMPANY_STEPS], error: null, judgement, reused });
}

/** Companies in the middle of something go back to waiting, so that Resume picks them up. */
function stop(view: SavedRun["view"], reason: string) {
  view.status = "stopped";
  view.error = reason;
  if (view.briefs === "working") view.briefs = "waiting";
  for (const company of view.companies) if (company.state === "working") company.state = "waiting";
}

export function createRuns(deps: RunDeps) {
  const live = new Map<string, SavedRun>();
  let active: SavedRun | null = null;
  /** The run that is going, named only to its owner. */
  const busy = (going: SavedRun, owner: Owner) => ({ busy: going.owner === owner ? going.id : "" });

  /** Saves one after another, so an older state can never overwrite a newer one. */
  function saver(run: SavedRun) {
    let last = Promise.resolve();
    return () => (last = last.then(() => deps.store.save(run)).catch((error) => console.error(`[picks] could not save run ${run.id}:`, error)));
  }

  async function runSample(run: SavedRun) {
    const { view } = run;
    const input: RunInput = {
      runId: run.id, today: deps.today(), previousRunId: null, instructions: run.instructions, questions: deps.questions,
      companies: run.companies.map((c) => ({ ...c, evidence: [], headlines: [] })),
    };
    const result = await deps.spawn("sample", run.owner)(JSON.stringify(input), (text) => {
      const line = hear(view, text);
      const company = view.companies.find((c) => c.symbol === line?.company);
      if (!company || line?.step !== "output" || line.state !== "done") return;
      finish(company, null, false);
      note(view, { company: company.symbol, step: "output", kind: "done", text: "Sample finished" });
    });
    if (result.code === 0) view.status = "done";
    else stop(view, failure(result.stderr, result.code));
  }

  async function runResearch(run: SavedRun, save: () => Promise<void>) {
    const { view } = run;
    const entry = (symbol: string) => view.companies.find((c) => c.symbol === symbol)!;
    const ready = new Map<string, Prepared>();

    /** Takes in a result. `paid` research is kept for reuse first, so a later failure cannot lose it. */
    async function take(company: StartCompany, output: CompanyOutput, reusedFrom?: Date) {
      const researchedAt = reusedFrom ?? (await deps.store.saveResearch(company, run.keys[company.symbol], output));
      const reused = !!reusedFrom;
      const judgement = await deps.store.saveReport(run, company, ready.get(company.symbol)!, output, { researchedAt, reused });
      finish(entry(company.symbol), judgement, reused);
      note(view, { company: company.symbol, step: "output", kind: "done", text: reused ? "Recent research used again, no credit spent" : "Report ready" });
    }

    await eachOf(run.companies.filter((c) => entry(c.symbol).state === "waiting"), async (company) => {
      try {
        note(view, { company: company.symbol, step: "documents", kind: "read", text: "Reading prices and figures from Yahoo Finance" });
        const prepared = await deps.prepare(company);
        if (!prepared) return fail(view, entry(company.symbol), "Yahoo Finance has no price for this company, so it was not researched.");
        ready.set(company.symbol, prepared);
        // Once its documents have been read, what it was read with stays; until then a newly added PDF counts.
        if (!run.keys[company.symbol] || !entry(company.symbol).done.length) run.keys[company.symbol] = await deps.store.researchKey(company, run.instructions, run.owner);
        // Finished just before a server stopped: already paid for.
        const written = await deps.readOutput(run.id, company.symbol);
        if (written) return await take(company, written);
        const fresh = await deps.store.freshResearch(company, run.keys[company.symbol]);
        if (fresh) return await take(company, fresh.output, fresh.researchedAt);
        if (!entry(company.symbol).done.includes("documents") && !(await deps.hasAnnualReport(company.symbol, run.owner))) fail(view, entry(company.symbol), needsAnnualReport([company.name]));
      } catch (error) {
        fail(view, entry(company.symbol), message(error, "Its figures could not be read."));
      } finally {
        void save();
      }
    });

    const todo = run.companies.filter((c) => entry(c.symbol).state === "waiting");
    if (todo.length) {
      const input: RunInput = {
        runId: run.id, today: deps.today(), previousRunId: run.previousRunId, instructions: run.instructions, questions: deps.questions,
        companies: todo.map((c) => ready.get(c.symbol)!.input),
      };
      let taking = Promise.resolve();
      const result = await deps.spawn("research", run.owner)(JSON.stringify(input), (text) => {
        const line = hear(view, text);
        if (!line) return; // a log line is saved with the next change, not one by one
        const company = todo.find((c) => c.symbol === line.company);
        if (company && line.step === "output" && line.state === "done") {
          taking = taking.then(async () => {
            const output = await deps.readOutput(run.id, company.symbol);
            if (!output) throw new Error("The finished research could not be read.");
            await take(company, output);
          }).catch((error) => fail(view, entry(company.symbol), message(error, "The result could not be saved."))).then(() => void save());
        }
        void save();
      });
      await taking;
      if (result.code !== 0) return stop(view, failure(result.stderr, result.code));
      for (const company of view.companies) {
        if (company.state === "waiting" || company.state === "working") fail(view, company, "The research agent gave no result for this company.");
      }
    }
    view.briefs = "done";
    view.status = "done";
  }

  /** `active` is already set by the caller, before anything is awaited. */
  function go(run: SavedRun) {
    live.set(run.id, run);
    const save = saver(run); // one queue for the whole run, so the last state is the one that stays
    (run.view.sample ? runSample(run) : runResearch(run, save))
      .catch((error) => stop(run.view, message(error, "The research agent could not start.")))
      .then(() => (run.view.sample ? undefined : save()))
      // Only new research counts: not what failed, was never reached, or was used again.
      .then(() => (run.view.sample ? undefined : deps.usage.giveBack(run, run.view.companies.filter((c) => c.state !== "done" || c.reused).map((c) => c.symbol))))
      .finally(() => (active = null));
  }

  const waiting = (run: SavedRun) => run.view.companies.filter((c) => c.state === "waiting").map((c) => c.symbol);

  async function begin(run: SavedRun): Promise<Started> {
    if (active) return busy(active, run.owner);
    active = run;
    try {
      if (!run.view.sample) {
        await deps.usage.take(run, waiting(run));
        await deps.store.save(run); // nothing is spent on a run that cannot be saved
      }
    } catch (error) {
      active = null;
      if (!run.view.sample) await deps.usage.giveBack(run, waiting(run));
      throw error;
    }
    go(run);
    return { id: run.id };
  }

  async function find(id: string): Promise<SavedRun | null> {
    const running = live.get(id);
    if (running) return running;
    const saved = await deps.store.load(id);
    if (saved?.view.status === "running") stop(saved.view, "The server restarted before this run finished.");
    return saved;
  }

  /** Null too when it is someone else's: they are not told that it exists. */
  async function findFor(id: string, owner: Owner) {
    const run = await find(id);
    return run?.owner === owner ? run : null;
  }

  const newRun = ({ owner, by }: Space, companies: StartCompany[], instructions: string, mode: RunMode, previousRunId: string | null, funnel?: RunFunnel): SavedRun => {
    const id = randomUUID();
    return {
      id, owner, by, instructions, previousRunId, companies, keys: {},
      view: {
        id, status: "running", sample: mode === "sample", briefs: "waiting", error: null, startedAt: new Date().toISOString(), ...(funnel && { funnel }),
        companies: companies.map(({ symbol, name, industry }) => ({
          symbol, name, industry, state: "waiting", step: null, done: [], error: null, reused: false, judgement: null,
        })),
      },
    };
  };

  const canResume = ({ view }: SavedRun) => !view.sample && view.status === "stopped" && view.companies.some((c) => c.state === "waiting");
  const canRetry = ({ view }: SavedRun) => !view.sample && view.status !== "running" && !canResume({ view } as SavedRun) && view.companies.some((c) => c.state === "failed");

  return {
    /** Whose run this is; undefined when it is not known. */
    ownerOf: async (id: string): Promise<Owner | undefined> => (await find(id))?.owner,

    async get(id: string, owner: Owner): Promise<RunView | null> {
      const run = await findFor(id, owner);
      return run && { ...run.view, canResume: canResume(run), canRetry: canRetry(run) };
    },

    start: (space: Space, companies: StartCompany[], instructions: string, mode: RunMode, funnel?: RunFunnel): Promise<Started> =>
      begin(newRun(space, companies, instructions, mode, null, funnel)),

    /** Carries on a stopped run under the same id. Null when there is nothing to resume. */
    async resume(id: string, { owner }: Space): Promise<Started | null> {
      const run = await findFor(id, owner);
      if (!run || !canResume(run)) return null;
      if (active) return busy(active, run.owner);
      run.view.status = "running";
      run.view.startedAt = new Date().toISOString();
      run.view.error = null;
      try {
        return await begin(run);
      } catch (error) {
        stop(run.view, "The run could not be saved, so it was not resumed.");
        throw error;
      }
    },

    /** A new run of only the companies that failed; it copies the steps they had finished. */
    async retry(id: string, space: Space): Promise<Started | null> {
      const run = await findFor(id, space.owner);
      if (!run || !canRetry(run)) return null;
      const failed = run.companies.filter((c) => run.view.companies.some((v) => v.symbol === c.symbol && v.state === "failed"));
      return begin(newRun(space, failed, run.instructions, "research", id));
    },
  };
}
