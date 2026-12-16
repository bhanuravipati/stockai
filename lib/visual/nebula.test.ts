import { test } from "node:test";
import assert from "node:assert/strict";
import { makePoints } from "./nebula";

test("same seed, same points", () => assert.deepEqual(makePoints(20, 7), makePoints(20, 7)));
test("points stay inside the unit sphere", () => assert.ok(makePoints(200, 1).every((p) => Math.hypot(p.x, p.y, p.z) <= 1)));
