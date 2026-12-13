import { test } from "node:test";
import assert from "node:assert/strict";
import { reusable, type SavedProfile } from "./profile";
import { QUESTIONS_VERSION } from "./questions";

const now = new Date("2026-12-13T00:00:00Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();
const facts = { sector: "Technology", industry: "Information Technology Services" };

const saved = (over: Partial<SavedProfile> = {}) =>
  ({ questionsVersion: QUESTIONS_VERSION, builtAt: daysAgo(1), ...facts, ...over }) as SavedProfile;

test("a profile 89 days old is reused, 90 days is not", () => {
  assert.equal(reusable(saved({ builtAt: daysAgo(89) }), facts, now, false), true);
  assert.equal(reusable(saved({ builtAt: daysAgo(90) }), facts, now, false), false);
});

test("refresh, a sector change or a new questions version rebuilds", () => {
  assert.equal(reusable(null, facts, now, false), false);
  assert.equal(reusable(saved(), facts, now, true), false);
  assert.equal(reusable(saved(), { ...facts, sector: "Healthcare" }, now, false), false);
  assert.equal(reusable(saved(), { ...facts, industry: "Software" }, now, false), false);
  assert.equal(reusable(saved({ questionsVersion: QUESTIONS_VERSION - 1 }), facts, now, false), false);
});

test("Yahoo returning no sector or industry is not a change", () => {
  assert.equal(reusable(saved(), {}, now, false), true);
});
