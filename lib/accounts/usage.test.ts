import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { byDay, monthStart, overLimit } from "./usage";

test("a month begins at midnight in India", () => {
  assert.equal(monthStart(new Date("2026-12-31T18:29:59Z")).toISOString(), "2026-11-30T18:30:00.000Z");
  assert.equal(monthStart(new Date("2026-12-31T18:30:00Z")).toISOString(), "2026-12-31T18:30:00.000Z"); // already January there
});

test("each day of the month so far is counted, empty ones too", () => {
  const days = byDay([new Date("2026-12-01T20:00:00Z"), new Date("2026-12-02T05:00:00Z"), new Date("2026-11-30T10:00:00Z")], new Date("2026-12-03T10:00:00Z"));
  assert.deepEqual(days, [{ day: "1 Dec", companies: 0 }, { day: "2 Dec", companies: 2 }, { day: "3 Dec", companies: 0 }]);
});

test("a limit is all or nothing, and says what is left", () => {
  assert.equal(overLimit(3, 17, 20, 50, 300, true), null);
  assert.match(overLimit(3, 18, 20, 50, 300, true)!, /organization has 2 companies left .* needs 3/);
  assert.match(overLimit(1, 2, 2, 50, 300, false)!, /^You have used all/);
  assert.match(overLimit(1, 0, 0, 0, 300, false)!, /used all/);
  assert.match(overLimit(1, 0, 20, 300, 300, true)!, /for everyone/);
  assert.equal(overLimit(5, 900, null, 10, 300, false), null, "the product's own runs are held only by the total");
});

test("every route that starts a paid run counts it", () => {
  const routes = readdirSync("app/api", { recursive: true, encoding: "utf8" }).filter((f) => path.basename(f) === "route.ts").map((f) => path.join("app/api", f));
  const starts = routes.filter((f) => /[jJ]obs\.(start|add)\(|healthQueue\.add\(|pickRuns\.(start|resume|retry)\(/.test(readFileSync(f, "utf8")));
  assert.equal(starts.length, 7);
  for (const f of starts) assert.match(readFileSync(f, "utf8"), /await take(One)?\(prisma, space|startedResponse\(/, f);
  assert.match(readFileSync("lib/picks/run-deps.ts", "utf8"), /take\(prisma, run, "picks"/);
});
