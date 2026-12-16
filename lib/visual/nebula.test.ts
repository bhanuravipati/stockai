import { test } from "node:test";
import assert from "node:assert/strict";
import { makePoints, project } from "./nebula";

test("same seed, same points", () => assert.deepEqual(makePoints(20, 7), makePoints(20, 7)));
test("points stay inside the unit sphere", () => assert.ok(makePoints(200, 1).every((p) => Math.hypot(p.x, p.y, p.z) <= 1)));
test("the centre projects to the middle", () => {
  const s = project({ x: 0, y: 0, z: 0 }, 1.2, 0.4, 800, 400);
  assert.deepEqual([s.x, s.y, s.depth], [400, 200, 0.5]);
});
test("nearer points have more depth", () =>
  assert.ok(project({ x: 0, y: 0, z: 1 }, 0, 0, 800, 400).depth > project({ x: 0, y: 0, z: -1 }, 0, 0, 800, 400).depth));
