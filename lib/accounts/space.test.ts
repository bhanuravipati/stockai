import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { documentsRoot } from "@/lib/equity/documents";
import { uploadsRoot } from "@/lib/picks/uploads";
import type { Viewer } from "./roles";
import { ownerFolder, spaceOf } from "./space";

const person: Viewer = { id: "u1", name: "A", email: "a@a.in", superAdmin: false, member: null };
const member: Viewer = { ...person, member: { organizationId: "acme", organizationName: "Acme", role: "operator" } };

test("people work in their own space, members in their organization's unless they switched", () => {
  assert.deepEqual(spaceOf(person), { owner: "person-u1", by: "u1" });
  assert.deepEqual(spaceOf(member), { owner: "org-acme", by: "u1" });
  assert.deepEqual(spaceOf({ ...member, personal: true }), { owner: "person-u1", by: "u1" });
  assert.deepEqual(spaceOf({ ...person, personal: true }), { owner: "person-u1", by: "u1" });
});

test("only the super admin has the reports with no owner", () => {
  assert.equal(spaceOf({ ...person, superAdmin: true }).owner, null);
  for (const v of [person, member, { ...member, personal: true }]) assert.notEqual(spaceOf(v).owner, null);
});

test("each owner's documents are in a folder of their own, and the product's stay where they were", () => {
  const roots = [null, "org-acme", "person-u1"].flatMap((o) => [documentsRoot(o, {}), uploadsRoot(o, {})]);
  assert.equal(new Set(roots).size, 6);
  for (const a of roots) for (const b of roots) assert.ok(a === b || !a.startsWith(b + path.sep), `${a} is inside ${b}`);
  assert.equal(documentsRoot(null, {}), path.resolve("research_spec/stock_doc"));
  for (const bad of ["", "..", "org-../x", "org-a/b", "acme"]) assert.throws(() => ownerFolder(bad, "x", "picks", {}));
});

/** Reads that are not for one owner, each for a reason. */
const SHARED = [
  "usualInputTokens", // an average of tokens, with nothing about whose
  "readReport", "readCards", // by run id, after `isOwnRun`
  "freshResearch", // its key holds the owner
];

test("every place that lists saved reports asks whose they are", () => {
  const files = ["app", "lib"].flatMap((dir) => readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => path.join(dir, f)))
    .filter((f) => /\.tsx?$/.test(f) && !f.includes("generated") && !f.includes(".test."));
  let seen = 0;
  for (const file of files) {
    const code = readFileSync(file, "utf8");
    for (const { index } of code.matchAll(/prisma\.(pickRun|pickReport|pickResearch|healthReport|equityReport|sentimentReport)\.(find\w+|count|aggregate|groupBy)\(/g)) {
      seen++;
      const inside = [...code.slice(0, index).matchAll(/(?:function|async) (\w+)\(/g)].at(-1)?.[1] ?? "";
      assert.ok(/\bowner\b/.test(code.slice(index, index + 220)) || SHARED.includes(inside) || inside === "load", `${file}: ${inside}`);
    }
  }
  assert.ok(seen >= 12, `only ${seen} found`);
});

test("every route that touches a run, report or document finds out who is asking, in each method", () => {
  const routes = readdirSync("app/api", { recursive: true, encoding: "utf8" }).filter((f) => path.basename(f) === "route.ts").map((f) => path.join("app/api", f));
  const private_ = /pickRuns|runsRoot|uploadsRoot|documentsRoot|latestScores|readTrackRecord|healthQueue|(sentiment|equity|health)Report\.|researchJobs|jobs\.get/;
  const checked = routes.filter((f) => private_.test(readFileSync(f, "utf8")));
  assert.ok(checked.length >= 18, `only ${checked.length} found`);
  for (const file of checked) {
    const code = readFileSync(file, "utf8");
    assert.equal(code.match(/await spaceFrom\(request\)/g)?.length, code.match(/export async function (GET|POST|PUT|PATCH|DELETE)/g)?.length, file);
  }
});
