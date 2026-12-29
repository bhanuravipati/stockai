import { test } from "node:test";
import assert from "node:assert/strict";
import { baseSymbol } from "./symbol";

test("search results with an exchange suffix become the plain symbol", () => {
  assert.equal(baseSymbol("jpl.ns"), "JPL");
  assert.equal(baseSymbol("RELIANCE.BO"), "RELIANCE");
  assert.equal(baseSymbol("M&M.NS"), "M&M");
});

test("a plain symbol is only upper-cased", () => {
  assert.equal(baseSymbol("tcs"), "TCS");
  assert.equal(baseSymbol("BAJAJ-AUTO"), "BAJAJ-AUTO");
});
