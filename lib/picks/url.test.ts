import assert from "node:assert/strict";
import { test } from "node:test";
import { readState, settingsQuery, writeState, type PickState } from "./url";

const read = (query: string) => readState(new URLSearchParams(query));
const state: PickState = { q: "Market Cap > 1000 AND ROE > 15", drop: ["ABC"], ind: ["Banks - Regional", "Drug Manufacturers - General"], pick: ["M&M", "X.BO"], hold: "long", risk: "low", review: true };

test("a state survives the round trip, including & in a symbol", () => {
  assert.deepEqual(read(writeState(state)), state);
});

test("an empty link gives the defaults", () => {
  assert.deepEqual(read(""), { q: "", drop: [], ind: [], pick: null, hold: "medium", risk: "medium", review: false });
});

test("defaults are left out of the link", () => {
  assert.equal(writeState(read("")), "");
});

test("choosing nobody is different from not having chosen", () => {
  assert.deepEqual(read(writeState({ ...state, pick: [] })).pick, []);
});

test("more than 10 picks are cut to 10", () => {
  const many = Array.from({ length: 12 }, (_, i) => `S${i}`).join(",");
  assert.equal(read(`pick=${many}`).pick?.length, 10);
});

test("unknown holding time and risk fall back to medium", () => {
  const { hold, risk } = read("hold=forever&risk=yolo");
  assert.deepEqual([hold, risk], ["medium", "medium"]);
});

test("hand-edited symbols are cleaned: once each, upper case, nothing unsafe", () => {
  assert.deepEqual(read("drop=abc,ABC,%20,..%2Fx").drop, ["ABC"]);
});

test("a run's link carries only the settings that are not standard", () => {
  assert.equal(settingsQuery({ hold: "medium", risk: "medium" }), "");
  assert.equal(settingsQuery({ hold: "long", risk: "medium" }), "?hold=long");
  const both = settingsQuery({ hold: "short", risk: "low" });
  const { hold, risk } = readState(new URLSearchParams(both));
  assert.deepEqual({ hold, risk }, { hold: "short", risk: "low" });
});
