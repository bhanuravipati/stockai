import assert from "node:assert/strict";
import { test } from "node:test";
import { takeTurns } from "./take-turns";

const tick = () => new Promise((r) => setTimeout(r, 0));

test("work over the limit waits its turn, in order, and is never refused", async () => {
  const turns = takeTurns("test-order", 2);
  const started: number[] = [];
  const finish: (() => void)[] = [];
  const all = [0, 1, 2, 3].map((n) => turns(() => new Promise<number>((r) => { started.push(n); finish[n] = () => r(n); })));
  await tick();
  assert.deepEqual(started, [0, 1]);
  finish[1]();
  await tick();
  assert.deepEqual(started, [0, 1, 2]);
  finish[0]();
  await tick();
  finish[2]();
  finish[3]();
  assert.deepEqual(await Promise.all(all), [0, 1, 2, 3]);
});

test("work that fails gives its place to the next", async () => {
  const turns = takeTurns("test-fail", 1);
  const bad = turns(async () => { throw new Error("no"); });
  const good = turns(async () => "ok");
  await assert.rejects(bad, /no/);
  assert.equal(await good, "ok");
});

test("the same name shares one line, so a dev-server reload does not add places", async () => {
  let free = () => {};
  const first = takeTurns("test-shared", 1)(() => new Promise<void>((r) => { free = r; }));
  let ran = false;
  const second = takeTurns("test-shared", 1)(async () => { ran = true; });
  await tick();
  assert.equal(ran, false);
  free();
  await Promise.all([first, second]);
  assert.equal(ran, true);
});
