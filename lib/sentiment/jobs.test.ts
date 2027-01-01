import { test } from "node:test";
import assert from "node:assert/strict";
import { createJobs } from "./jobs";
import { STEP_IDS, type OnProgress } from "./progress";

const settle = () => new Promise((resolve) => setImmediate(resolve));

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
}

test("a second start while one runs returns busy", async () => {
  const jobs = createJobs(STEP_IDS);
  const first = deferred();
  jobs.start("tcs", () => first.promise);
  assert.deepEqual(jobs.start("INFY", async () => {}), { busy: "TCS" });
  first.resolve();
  await settle();
  assert.equal(jobs.get("TCS")?.state, "done");
  assert.ok("job" in jobs.start("INFY", async () => {}));
});

test("progress shows on the job", () => {
  const jobs = createJobs(STEP_IDS);
  let report!: OnProgress;
  jobs.start("TCS", (onProgress) => ((report = onProgress), new Promise(() => {})));
  report("company", "working");
  assert.equal(jobs.get("tcs")?.steps.company, "working");
  assert.equal(jobs.get("tcs")?.steps.verdict, "waiting");
});

test("a failed job marks its working steps failed and frees the slot", async () => {
  const jobs = createJobs(STEP_IDS);
  jobs.start("TCS", async (onProgress) => {
    onProgress("company", "done");
    onProgress("outlook", "working");
    throw new Error("search failed");
  });
  await settle();
  const job = jobs.get("TCS")!;
  assert.equal(job.state, "failed");
  assert.equal(job.error, "search failed");
  assert.equal(job.steps.company, "done");
  assert.equal(job.steps.outlook, "failed");
  assert.ok("job" in jobs.start("TCS", async () => {}));
});

test("a symbol never run has no job", () => {
  assert.equal(createJobs(STEP_IDS).get("TCS"), null);
});

test("research and sentiment jobs keep separate steps and slots", async () => {
  const sentiment = createJobs(STEP_IDS);
  const research = createJobs(["documents", "report"] as const);
  sentiment.start("TCS", () => new Promise(() => {}));
  const started = research.start("TCS", async (onProgress) => onProgress("report", "working"));
  assert.ok("job" in started);
  await settle();
  assert.deepEqual(research.get("TCS")?.steps, { documents: "waiting", report: "done" });
  assert.equal(sentiment.get("TCS")?.state, "running");
});

test("another owner cannot see a run, nor learn which company it is about", () => {
  const jobs = createJobs(STEP_IDS);
  jobs.start("TCS", () => new Promise(() => {}), "org-acme");
  assert.equal(jobs.get("tcs", "org-acme")?.state, "running");
  assert.equal(jobs.get("TCS", "org-beta"), null);
  assert.equal(jobs.get("TCS"), null);
  assert.deepEqual(jobs.start("INFY", async () => {}, "org-beta"), { busy: "Another company" });
});

test("a queue runs one after another, and a single start waits for all of it", async () => {
  const jobs = createJobs(STEP_IDS);
  const [a, b] = [deferred(), deferred()];
  assert.equal(jobs.add("A", () => a.promise), true);
  assert.equal(jobs.add("B", () => b.promise), true);
  assert.equal(jobs.add("b", () => b.promise), false, "a second click must not pay twice");
  assert.deepEqual(jobs.all().map((j) => [j.symbol, j.state]), [["A", "running"], ["B", "queued"]]);
  a.resolve();
  await settle();
  assert.deepEqual(jobs.all().map((j) => j.state), ["done", "running"]);
  assert.deepEqual(jobs.start("C", async () => {}), { busy: "B" });
  b.resolve();
  await settle();
  assert.ok("job" in jobs.start("C", async () => {}));
});

test("the queue goes on after a single start", async () => {
  const jobs = createJobs(STEP_IDS);
  const first = deferred();
  jobs.start("A", () => first.promise);
  jobs.add("B", async () => {});
  assert.equal(jobs.get("B")?.state, "queued");
  first.resolve();
  await settle();
  assert.equal(jobs.get("B")?.state, "done");
});

test("stopping drops only this owner's waiting ones", async () => {
  const jobs = createJobs(STEP_IDS);
  const first = deferred();
  jobs.add("A", () => first.promise, "org-acme");
  jobs.add("B", async () => {}, "org-acme");
  jobs.add("C", async () => {}, "org-beta");
  assert.deepEqual(jobs.stopWaiting("org-acme"), ["B"]);
  assert.deepEqual(jobs.all("org-acme").map((j) => j.symbol), ["A"]);
  first.resolve();
  await settle();
  assert.equal(jobs.get("C", "org-beta")?.state, "done");
  assert.equal(jobs.get("B", "org-acme"), null);
});

test("two failures in a row stop the rest of that queue, one does not", async () => {
  const jobs = createJobs(STEP_IDS);
  const ran: string[] = [];
  const work = (name: string, ok: boolean) => async () => {
    ran.push(name);
    if (!ok) throw new Error("no credit");
  };
  jobs.add("A", work("A", false), "me");
  jobs.add("B", work("B", true), "me");
  jobs.add("C", work("C", false), "me");
  jobs.add("D", work("D", false), "me");
  jobs.add("E", work("E", true), "me");
  jobs.add("X", work("X", true), "other");
  for (let i = 0; i < 8; i++) await settle();
  assert.deepEqual(ran, ["A", "B", "C", "D", "X"]);
  assert.equal(jobs.get("E", "me")?.state, "failed");
  assert.match(jobs.get("E", "me")!.error!, /^Not started/);
  jobs.add("E", work("E", true), "me");
  await settle();
  assert.equal(jobs.get("E", "me")?.state, "done", "trying again starts afresh");
});
