import assert from "node:assert/strict";
import { test } from "node:test";
import { createRuns, type Prepared, type RunDeps, type SavedRun, type StartCompany } from "./run";
import type { Spawn } from "@/lib/agents/run-agent";
import type { CompanyOutput } from "./types";
import { COMMAND_LINE as ME } from "@/lib/accounts/space";

const companies: StartCompany[] = [
  { symbol: "AAA", exchange: "NSE", name: "A Ltd", sector: null, industry: "Widgets" },
  { symbol: "BBB", exchange: "BSE", name: "B Ltd", sector: "Industrials", industry: null },
];
const output = (symbol: string): CompanyOutput => ({
  symbol, answers: [], objections: [], redFlags: [],
  story: { headline: null, whyItCouldWork: null, caseAgainst: null, futureGrowth: null, strengths: [], weaknesses: [], opportunities: [], threats: [], wouldChange: [] },
  documents: [], sources: [], gaps: [], removedByReview: 0, model: "m", usage: { inputTokens: 1, outputTokens: 1, searches: 0 },
});
const judgement = { total: 70, verdict: "top_pick" as const, reason: "ok", coverage: 90, evidence: "strong" as const };
const settled = async () => { for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve)); };

/** The outside world, in memory. The test drives the agent by hand. */
function world(over: Partial<RunDeps> = {}) {
  const rows = new Map<string, SavedRun>();
  const files = new Map<string, CompanyOutput>();
  const research: string[] = [];
  /** Companies counted toward the month, as "run/symbol". */
  const counted = new Set<string>();
  const reports: { run: string; symbol: string; reused: boolean }[] = [];
  const fresh = new Map<string, CompanyOutput>();
  const agent = {
    calls: [] as { mode: string; input: { runId: string; previousRunId: string | null; instructions: string; today: string; companies: { symbol: string }[] } }[],
    say: (() => {}) as (data: object) => void,
    end: (() => {}) as (code: number, stderr?: string) => void,
  };
  const spawn = (mode: "sample" | "research"): Spawn => (stdin, onLine) =>
    new Promise((resolve) => {
      agent.calls.push({ mode, input: JSON.parse(stdin) });
      agent.say = (data) => onLine?.(`PROGRESS ${JSON.stringify(data)}`);
      agent.end = (code, stderr = "") => resolve({ code, stdout: "[]", stderr });
    });
  const deps: RunDeps = {
    spawn,
    today: () => "2026-12-22",
    questions: [{ id: "news_flow", domain: "news", text: "q" }],
    hasAnnualReport: async () => true,
    prepare: async (c) => ({ input: { ...c, evidence: [], headlines: [] } }) as unknown as Prepared,
    readOutput: async (id, symbol) => files.get(`${id}/${symbol}`) ?? null,
    store: {
      save: async (run) => void rows.set(run.id, structuredClone(run)),
      load: async (id) => structuredClone(rows.get(id) ?? null),
      freshResearch: async (c) => (fresh.has(c.symbol) ? { output: fresh.get(c.symbol)!, researchedAt: new Date(0) } : null),
      researchKey: async (c) => `key-${c.symbol}`,
      saveResearch: async (c) => { research.push(c.symbol); return new Date(); },
      saveReport: async (run, c, _p, _o, { reused }) => { reports.push({ run: run.id, symbol: c.symbol, reused }); return judgement; },
    },
    usage: {
      take: async (run, symbols) => symbols.forEach((s) => counted.add(`${run.id}/${s}`)),
      giveBack: async (run, symbols) => symbols.forEach((s) => counted.delete(`${run.id}/${s}`)),
    },
    ...over,
  };
  const finish = (id: string, symbol: string) => { files.set(`${id}/${symbol}`, output(symbol)); agent.say({ company: symbol, step: "output", state: "done" }); };
  return { runs: createRuns(deps), deps, agent, rows, files, research, reports, fresh, finish, counted };
}
const started = async (w: ReturnType<typeof world>, mode: "sample" | "research" = "research", instructions = "") => {
  const r = await w.runs.start(ME, companies, instructions, mode);
  assert.ok("id" in r);
  await settled();
  return r.id;
};
const view = async (w: ReturnType<typeof world>, id: string) => (await w.runs.get(id, null))!;

test("a sample run asks Yahoo and the database for nothing", async () => {
  const never = async () => { throw new Error("must not be called"); };
  const w = world({ prepare: never, store: { save: never, load: async () => null, researchKey: never, freshResearch: never, saveResearch: never, saveReport: never } });
  const id = await started(w, "sample", "check the debt");
  assert.equal(w.agent.calls[0].mode, "sample");
  assert.equal(w.agent.calls[0].input.instructions, "check the debt");
  w.agent.say({ company: "AAA", step: "output", state: "done" });
  w.agent.say({ company: "BBB", step: "output", state: "done" });
  w.agent.end(0);
  await settled();
  const v = await view(w, id);
  assert.deepEqual([v.status, v.sample, v.canResume, v.canRetry], ["done", true, false, false]);
  assert.deepEqual(v.companies.map((c) => [c.state, c.judgement]), [["done", null], ["done", null]]);
});

test("progress lines move each company along", async () => {
  const w = world();
  const id = await started(w);
  w.agent.say({ step: "briefs", state: "working" });
  assert.equal((await view(w, id)).briefs, "working");
  w.agent.say({ step: "briefs", state: "done" });
  w.agent.say({ company: "AAA", step: "documents", state: "done" });
  w.agent.say({ company: "AAA", step: "team", state: "working" });
  const [a, b] = (await view(w, id)).companies;
  assert.deepEqual([a.state, a.step, a.done], ["working", "team", ["documents"]]);
  assert.equal(b.state, "waiting");
});

test("a finished company is saved with its score; a failed one can be tried again in a new run", async () => {
  const w = world();
  const id = await started(w);
  w.finish(id, "AAA");
  w.agent.say({ company: "BBB", step: "output", state: "failed", error: "check failed: away" });
  w.agent.end(0);
  await settled();
  const v = await view(w, id);
  assert.deepEqual([v.status, v.canRetry, v.canResume], ["done", true, false]);
  assert.deepEqual([v.companies[0].state, v.companies[0].judgement?.total], ["done", 70]);
  assert.deepEqual([v.companies[1].state, v.companies[1].error], ["failed", "check failed: away"]);
  assert.deepEqual(w.research, ["AAA"]);

  const again = await w.runs.retry(id, ME);
  assert.ok(again && "id" in again && again.id !== id);
  await settled();
  const input = w.agent.calls[1].input;
  assert.deepEqual([input.previousRunId, input.companies.map((c) => c.symbol)], [id, ["BBB"]]);
});

test("fresh research is reused: no agent, no credit, but a report with today's prices", async () => {
  const w = world();
  w.fresh.set("AAA", output("AAA")).set("BBB", output("BBB"));
  const id = await started(w);
  assert.equal(w.agent.calls.length, 0);
  const v = await view(w, id);
  assert.equal(v.status, "done");
  assert.ok(v.companies.every((c) => c.reused && c.state === "done"));
  assert.deepEqual(w.reports.map((r) => r.reused), [true, true]);
  assert.deepEqual(w.research, []);
});

test("only companies without fresh research go to the agent", async () => {
  const w = world();
  w.fresh.set("AAA", output("AAA"));
  await started(w);
  assert.deepEqual(w.agent.calls[0].input.companies.map((c) => c.symbol), ["BBB"]);
});

test("a company Yahoo has no price for is refused before any AI is used", async () => {
  const w = world({ prepare: async (c) => (c.symbol === "AAA" ? null : ({ input: { ...c, evidence: [], headlines: [] } } as unknown as Prepared)) });
  const id = await started(w);
  assert.deepEqual(w.agent.calls[0].input.companies.map((c) => c.symbol), ["BBB"]);
  assert.match((await view(w, id)).companies[0].error!, /no price/);
});

test("an agent that dies leaves a stopped run, which resumes with the same id", async () => {
  const w = world();
  const id = await started(w);
  w.finish(id, "AAA");
  w.agent.say({ company: "BBB", step: "documents", state: "done" });
  w.agent.say({ company: "BBB", step: "team", state: "working" });
  w.agent.end(1, "Research failed: out of memory");
  await settled();
  let v = await view(w, id);
  assert.deepEqual([v.status, v.error, v.canResume], ["stopped", "Research failed: out of memory", true]);
  assert.deepEqual(v.companies.map((c) => c.state), ["done", "waiting"]);

  assert.deepEqual(await w.runs.resume(id, ME), { id });
  await settled();
  assert.equal(w.agent.calls[1].input.runId, id);
  assert.deepEqual(w.agent.calls[1].input.companies.map((c) => c.symbol), ["BBB"]);
  v = await view(w, id);
  assert.deepEqual([v.status, v.error, v.companies[1].done], ["running", null, ["documents"]]);
  w.finish(id, "BBB");
  w.agent.end(0);
  await settled();
  assert.equal((await view(w, id)).status, "done");
  assert.equal(w.reports.length, 2);
});

test("after a server restart a running run reads as stopped, and work finished meanwhile is not paid for again", async () => {
  const before = world();
  const id = await started(before);
  before.agent.say({ company: "AAA", step: "team", state: "working" });
  await settled();
  before.files.set(`${id}/AAA`, output("AAA")); // written just before the server died
  const after = { ...before, runs: createRuns(before.deps) };
  const v = await view(after, id);
  assert.deepEqual([v.status, v.canResume], ["stopped", true]);
  await after.runs.resume(id, ME);
  await settled();
  assert.deepEqual(after.agent.calls[1].input.companies.map((c) => c.symbol), ["BBB"]);
  assert.equal((await view(after, id)).companies[0].state, "done");
});

test("only one run at a time, even when two start together", async () => {
  const w = world();
  const [first, second] = await Promise.all([w.runs.start(ME, companies, "", "research"), w.runs.start(ME, companies, "", "research")]);
  assert.ok("id" in first);
  assert.deepEqual(second, { busy: first.id });
  await settled();
  assert.equal(w.agent.calls.length, 1);
  w.agent.end(1, "stop");
  await settled();
  assert.ok("id" in (await w.runs.start(ME, companies, "", "sample")));
  assert.ok("busy" in (await w.runs.resume(first.id, ME))!, "resume waits its turn too");
});

test("a company the agent never reports on is failed, not left waiting", async () => {
  const w = world();
  const id = await started(w);
  w.finish(id, "AAA");
  w.agent.end(0);
  await settled();
  const v = await view(w, id);
  assert.deepEqual([v.status, v.companies[1].state], ["done", "failed"]);
});

test("a result that cannot be read or saved fails that company only", async () => {
  const w = world();
  const id = await started(w);
  w.agent.say({ company: "AAA", step: "output", state: "done" }); // no file
  w.finish(id, "BBB");
  w.agent.end(0);
  await settled();
  assert.deepEqual((await view(w, id)).companies.map((c) => c.state), ["failed", "done"]);
});

test("the run cannot be created when it cannot be saved, so nothing is spent", async () => {
  const w = world();
  w.deps.store.save = async () => { throw new Error("database away"); };
  await assert.rejects(w.runs.start(ME, companies, "", "research"), /database away/);
  assert.equal(w.agent.calls.length, 0);
  w.deps.store.save = async () => {};
  assert.ok("id" in (await w.runs.start(ME, companies, "", "research")), "the failed start does not block the next");
});

test("unknown, unfinished and sample runs cannot be resumed or retried", async () => {
  const w = world();
  assert.equal(await w.runs.get("nope", null), null);
  assert.equal(await w.runs.resume("nope", ME), null);
  assert.equal(await w.runs.retry("nope", ME), null);
});

test("a slow earlier save cannot turn a finished run back into a running one", async () => {
  const w = world();
  const kept: string[] = [];
  let slow = false;
  w.deps.store.save = async (run) => {
    const { status } = structuredClone(run.view);
    if (slow) { slow = false; await new Promise((resolve) => setTimeout(resolve, 30)); }
    kept.push(status);
  };
  const id = await started(w);
  w.finish(id, "AAA");
  w.finish(id, "BBB");
  await settled();
  slow = true;
  w.agent.say({ step: "briefs", state: "done" }); // this save is still on its way when the run ends
  await settled();
  w.agent.end(0);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(kept.at(-1), "done");
});

test("research is filed under the documents it was started with, even after a resume", async () => {
  const w = world();
  let documents = "old";
  const filed: string[] = [];
  w.deps.store.researchKey = async () => documents;
  w.deps.store.saveResearch = async (_c, key) => { filed.push(key); return new Date(); };
  const id = await started(w);
  documents = "new"; // a PDF is added while the agent works
  w.finish(id, "AAA");
  w.agent.say({ company: "BBB", step: "documents", state: "done" });
  w.agent.end(1, "died");
  await settled();
  await w.runs.resume(id, ME);
  await settled();
  w.finish(id, "BBB");
  w.agent.end(0);
  await settled();
  assert.deepEqual(filed, ["old", "old"]);
});

test("a late progress line does not bring a failed company back", async () => {
  const w = world();
  const id = await started(w);
  w.agent.say({ company: "AAA", step: "output", state: "failed", error: "away" });
  w.agent.say({ company: "AAA", step: "team", state: "working" });
  assert.equal((await view(w, id)).companies[0].state, "failed");
});

test("a PDF added before a stopped run is resumed counts for companies that had not begun", async () => {
  const w = world();
  let documents = "old";
  const filed: string[] = [];
  w.deps.store.researchKey = async () => documents;
  w.deps.store.saveResearch = async (c, key) => { filed.push(`${c.symbol} ${key}`); return new Date(); };
  const id = await started(w);
  w.agent.say({ company: "AAA", step: "documents", state: "done" });
  w.agent.end(1, "died");
  await settled();
  documents = "new";
  await w.runs.resume(id, ME);
  await settled();
  w.finish(id, "AAA");
  w.finish(id, "BBB");
  w.agent.end(0);
  await settled();
  assert.deepEqual(filed, ["AAA old", "BBB new"]);
});

test("a run keeps how its companies were chosen", async () => {
  const w = world();
  const funnel = { screened: 500, matched: 64, inIndustries: 18, leftOut: [] };
  const r = await w.runs.start(ME, companies, "", "research", funnel);
  assert.ok("id" in r);
  await settled();
  assert.deepEqual((await view(w, r.id)).funnel, funnel);
  assert.deepEqual(w.rows.get(r.id)?.view.funnel, funnel);
});

test("a company without an annual report is not researched, and the others are", async () => {
  const w = world({ hasAnnualReport: async (symbol) => symbol !== "AAA" });
  const id = await started(w);
  assert.deepEqual(w.agent.calls[0].input.companies.map((c) => c.symbol), ["BBB"]);
  assert.deepEqual([(await view(w, id)).companies[0].state, (await view(w, id)).companies[0].error], ["failed", "Add the annual report of A Ltd. Research cannot start without it."]);
});

test("research already paid for is kept though its annual report has been removed since", async () => {
  const w = world({ hasAnnualReport: async () => false });
  w.fresh.set("AAA", output("AAA"));
  const id = await started(w);
  assert.equal(w.agent.calls.length, 0);
  assert.deepEqual((await view(w, id)).companies.map((c) => c.state), ["done", "failed"]);
});

test("a stopped run whose documents were already read carries on without asking again", async () => {
  let there = true;
  const w = world({ hasAnnualReport: async () => there });
  const id = await started(w);
  w.agent.say({ company: "AAA", step: "documents", state: "done" });
  w.agent.end(1, "Research failed: away");
  await settled();
  there = false;
  await w.runs.resume(id, ME);
  await settled();
  assert.deepEqual(w.agent.calls[1].input.companies.map((c) => c.symbol), ["AAA"]);
});

test("the log says what happened, in order, and keeps counting after old lines are dropped", async () => {
  const w = world();
  const id = await started(w);
  w.agent.say({ company: "AAA", step: "team", state: "working" });
  for (let i = 0; i < 600; i++) w.agent.say({ company: "AAA", step: "team", log: { kind: "search", text: `search ${i}` } });
  w.agent.say({ company: "AAA", step: "output", state: "failed", error: "away" });
  const { log = [], counts, companies: [a] } = await view(w, id);
  assert.equal(log.length, 500);
  assert.equal(counts?.search, 600);
  assert.deepEqual([log.at(-1)?.kind, log.at(-1)?.text, log.at(-2)?.text], ["fail", "away", "search 599"]);
  assert.ok(log.every((l, i) => i === 0 || l.n === log[i - 1].n + 1));
  assert.equal(a.state, "failed");
});

test("a run is only its owner's: nobody else can see, resume or retry it, or learn its id", async () => {
  const w = world();
  const acme = { owner: "org-acme", by: "asha" };
  const other = { owner: "org-beta", by: "bela" };
  const r = await w.runs.start(acme, companies, "", "research");
  assert.ok("id" in r);
  await settled();
  assert.ok(await w.runs.get(r.id, "org-acme"));
  for (const owner of ["org-beta", "person-asha", null]) assert.equal(await w.runs.get(r.id, owner), null);
  assert.equal(await w.runs.ownerOf(r.id), "org-acme");
  assert.equal(await w.runs.ownerOf("unknown"), undefined);
  assert.deepEqual(await w.runs.start(other, companies, "", "research"), { busy: "" });
  assert.deepEqual(await w.runs.start(acme, companies, "", "research"), { busy: r.id });

  w.agent.say({ company: "AAA", step: "output", state: "failed", error: "no" });
  w.agent.end(1, "stopped");
  await settled();
  assert.equal(await w.runs.resume(r.id, other), null);
  assert.ok("id" in (await w.runs.resume(r.id, acme))!);
  await settled();
  w.finish(r.id, "BBB");
  await settled();
  w.agent.end(0);
  await settled();
  assert.equal(await w.runs.retry(r.id, other), null);
  const again = await w.runs.retry(r.id, acme);
  assert.ok(again && "id" in again);
  assert.equal(w.rows.get(again.id)?.owner, "org-acme");
});

test("only new research counts toward the month", async () => {
  const w = world();
  w.fresh.set("AAA", output("AAA")); // used again, so free
  const id = await started(w);
  assert.equal(w.counted.size, 2, "taken before anything starts");
  await settled();
  w.finish(id, "BBB");
  await settled();
  w.agent.end(0);
  await settled();
  assert.deepEqual([...w.counted], [`${id}/BBB`]);
});

test("a run that stops gives back what it did not research, and takes it again when resumed", async () => {
  const w = world();
  const id = await started(w);
  await settled();
  w.finish(id, "AAA");
  await settled();
  w.agent.end(1, "Error: out of credit");
  await settled();
  assert.deepEqual([...w.counted], [`${id}/AAA`]);
  await w.runs.resume(id, ME);
  assert.equal(w.counted.size, 2);
});

test("a full month starts nothing, and leaves the way free for others", async () => {
  let full = true;
  const w = world({ usage: { take: async () => { if (full) throw new Error("full"); }, giveBack: async () => {} } });
  await assert.rejects(w.runs.start(ME, companies, "", "research"), /full/);
  assert.equal(w.agent.calls.length + w.rows.size, 0);
  assert.ok("id" in (await w.runs.start(ME, companies, "", "sample")), "a sample is free");
  w.agent.end(0);
  await settled();
  full = false;
  await started(w);
});
