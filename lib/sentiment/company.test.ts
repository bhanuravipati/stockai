import { test } from "node:test";
import assert from "node:assert/strict";
import { companyForRun } from "./company";

const known = { id: "c1", symbol: "TCS.NS" };

test("a company already in the list is used as it is", async () => {
  let looked = false;
  const found = await companyForRun("TCS.NS", {
    find: async () => known,
    resolve: async () => ((looked = true), null),
  });
  assert.equal(found, known);
  assert.equal(looked, false);
});

test("a company found by search but never opened is added from Yahoo", async () => {
  const added = { id: "c2", symbol: "MUTHOOTFIN.NS" };
  const found = await companyForRun("MUTHOOTFIN.NS", { find: async () => null, resolve: async () => added });
  assert.equal(found, added);
});

test("a symbol Yahoo does not know stays unknown", async () => {
  assert.equal(await companyForRun("NOPE.NS", { find: async () => null, resolve: async () => null }), null);
});
