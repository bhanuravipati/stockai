import assert from "node:assert/strict";
import { test } from "node:test";
import { comparedWith } from "./universe";

const rows = Array.from({ length: 2000 }, (_, i) => ({ symbol: `S${i}`, name: `S${i}` }));

test("a large company is compared with the 500 largest, a smaller one with everybody", () => {
  assert.equal(comparedWith(rows, "S499").length, 500);
  assert.equal(comparedWith(rows, "S500").length, 2000);
  assert.equal(comparedWith(rows, "UNKNOWN").length, 2000);
});
