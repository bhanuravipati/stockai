import { test } from "node:test";
import assert from "node:assert/strict";
import { IDLE_SPEED, step } from "./spin";

test("turns at the idle speed when left alone", () => {
  assert.deepEqual(step({ angle: 1, speed: IDLE_SPEED }, 100), { angle: 1 + IDLE_SPEED * 100, speed: IDLE_SPEED });
});
test("a flick slows back towards the idle speed", () => {
  const next = step({ angle: 0, speed: 0.01 }, 16);
  assert.ok(next.speed < 0.01 && next.speed > IDLE_SPEED);
});
test("a long pause between frames does not jump", () => {
  assert.equal(step({ angle: 0, speed: IDLE_SPEED }, 60_000).angle, IDLE_SPEED * 100);
});
