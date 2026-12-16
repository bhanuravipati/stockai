import { test } from "node:test";
import assert from "node:assert/strict";
import { tiltFor } from "./tilt";

test("flat in the middle", () => assert.deepEqual(tiltFor(100, 50, 200, 100, 6), { rx: 0, ry: 0, gx: 50, gy: 50 }));
test("corner tilts towards the cursor", () => assert.deepEqual(tiltFor(200, 0, 200, 100, 6), { rx: 6, ry: 6, gx: 100, gy: 0 }));
test("clamped outside the card", () => assert.deepEqual(tiltFor(999, -999, 200, 100, 6), { rx: 6, ry: 6, gx: 100, gy: 0 }));
test("no size means no tilt", () => assert.deepEqual(tiltFor(5, 5, 0, 0, 6), { rx: 0, ry: 0, gx: 50, gy: 50 }));
