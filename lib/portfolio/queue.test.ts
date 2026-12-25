import assert from "node:assert/strict";
import { test } from "node:test";
import { createQueue } from "./queue";

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const held = () => {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { promise, release };
};

test("runs a few at once and starts the next when one ends", async () => {
  const queue = createQueue(2);
  const [a, b, c] = [held(), held(), held()];
  queue.add("A", () => a.promise);
  queue.add("B", () => b.promise);
  queue.add("C", () => c.promise);
  assert.deepEqual(["A", "B", "C"].map((s) => queue.get(s)?.state), ["running", "running", "queued"]);
  a.release();
  await tick();
  assert.deepEqual(["A", "B", "C"].map((s) => queue.get(s)?.state), ["done", "running", "running"]);
  b.release();
  c.release();
});

test("a company already queued or running is not started twice, but can be checked again later", async () => {
  const queue = createQueue(1);
  const a = held();
  let runs = 0;
  const work = () => (runs++, a.promise);
  assert.equal(queue.add("A", work), true);
  assert.equal(queue.add("A", work), false);
  a.release();
  await tick();
  assert.equal(queue.add("A", work), true);
  await tick();
  assert.equal(runs, 2);
});

test("a failure is kept with its step and does not block the queue", async (t) => {
  t.mock.method(console, "error", () => {});
  const queue = createQueue(1);
  queue.add("A", async (progress) => {
    progress("figures", "working");
    throw new Error("no data");
  });
  queue.add("B", async () => {});
  await tick();
  assert.equal(queue.get("A")?.error, "no data");
  assert.equal(queue.get("A")?.steps.figures, "failed");
  assert.equal(queue.get("B")?.state, "done");
});
