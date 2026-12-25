import assert from "node:assert/strict";
import { test } from "node:test";
import { readFunnel } from "./funnel-schema";

const good = { screened: 500, matched: 64, inIndustries: 18, leftOut: [{ symbol: "M&M", name: "Mahindra", reason: "not_top_three" }] };

test("good counts are kept and bad ones dropped", () => {
  assert.deepEqual(readFunnel(good), good);
  for (const bad of [undefined, null, "x", { ...good, screened: -1 }, { ...good, leftOut: [{ symbol: "../x", name: "", reason: "not_chosen" }] }, { ...good, leftOut: [{ ...good.leftOut[0], reason: "other" }] }]) {
    assert.equal(readFunnel(bad), undefined);
  }
});
