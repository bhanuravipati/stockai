import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { isRunId, livesOnDisk, readCompanyOutput, readRunFromDisk, runsRoot } from "./disk";
import { COMPANY_STEPS } from "./run-view";

const fixturePath = path.join(
  process.cwd(),
  "agents/picks/tests/fixtures/company-output.json"
);

async function loadFixture(): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(fixturePath, "utf8")) as Record<string, unknown>;
}

async function withTempDir(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "picks-disk-"));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function makeInput(runId: string, symbols: string[]) {
  return {
    runId,
    today: "2026-12-22",
    previousRunId: null,
    instructions: "",
    questions: [
      { id: "business.moat", domain: "business", text: "Does it have an edge?" },
      { id: "crowd.mood", domain: "crowd", text: "Are investors hopeful?" },
    ],
    companies: symbols.map((symbol) => ({
      symbol,
      exchange: "NSE",
      name: `${symbol} Name`,
      sector: "Technology",
      industry: "Software",
      evidence: [],
      headlines: [],
    })),
  };
}

test("runsRoot defaults to agents/picks/runs and honors PICKS_RUNS_DIR", () => {
  assert.equal(runsRoot({}), path.resolve(process.cwd(), "agents/picks/runs"));
  assert.equal(runsRoot({ PICKS_RUNS_DIR: "/custom/runs" }), path.resolve("/custom/runs"));
});

test("isRunId accepts safe ids and rejects traversal or invalid characters", () => {
  assert.equal(isRunId("run-123_abc"), true);
  assert.equal(isRunId("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(isRunId("a".repeat(64)), true);

  for (const bad of ["", "..", "../x", "a/b", "-lead", "_lead", "a".repeat(65), "has space", "a.b"]) {
    assert.equal(isRunId(bad), false, `expected false for ${JSON.stringify(bad)}`);
  }
});

test("readRunFromDisk builds done/sample view when all outputs exist and are sample", async () => {
  await withTempDir(async (root) => {
    const id = "run-done-1";
    const fixture = await loadFixture();
    await mkdir(path.join(root, id, "M&M"), { recursive: true });
    await writeFile(path.join(root, id, "input.json"), JSON.stringify(makeInput(id, ["M&M"])));
    await writeFile(path.join(root, id, "M&M", "output.json"), JSON.stringify(fixture));

    const view = await readRunFromDisk(root, id);
    assert.ok(view);
    assert.equal(view.id, id);
    assert.equal(view.status, "done");
    assert.equal(view.sample, true);
    assert.equal(view.briefs, "done");
    assert.equal(view.companies.length, 1);
    assert.equal(view.companies[0].symbol, "M&M");
    assert.equal(view.companies[0].state, "done");
    assert.deepEqual(view.companies[0].done, [...COMPANY_STEPS]);
  });
});

test("readRunFromDisk reports stopped when a company lacks output and sample false when model differs", async () => {
  await withTempDir(async (root) => {
    const id = "run-partial-2";
    const fixture = await loadFixture();
    await mkdir(path.join(root, id, "ALPHA"), { recursive: true });
    await writeFile(path.join(root, id, "input.json"), JSON.stringify(makeInput(id, ["ALPHA", "BETA"])));
    await writeFile(
      path.join(root, id, "ALPHA", "output.json"),
      JSON.stringify({ ...fixture, symbol: "ALPHA", model: "claude-sonnet" })
    );

    const view = await readRunFromDisk(root, id);
    assert.ok(view);
    assert.equal(view.status, "stopped");
    assert.equal(view.sample, false);
    assert.equal(view.companies[0].state, "done");
    assert.equal(view.companies[1].state, "waiting");
  });
});

test("readRunFromDisk returns null for invalid id or missing run", async () => {
  await withTempDir(async (root) => {
    assert.equal(await readRunFromDisk(root, "../escape"), null);
    assert.equal(await readRunFromDisk(root, "does-not-exist"), null);
  });
});

test("readCompanyOutput loads and validates fixture output and rejects bad paths or unsafe urls", async () => {
  await withTempDir(async (root) => {
    const id = "run-company-1";
    const fixture = await loadFixture();
    await mkdir(path.join(root, id, "M&M"), { recursive: true });
    await writeFile(path.join(root, id, "input.json"), JSON.stringify(makeInput(id, ["M&M"])));
    await writeFile(path.join(root, id, "M&M", "output.json"), JSON.stringify(fixture));

    const result = await readCompanyOutput(root, id, "M&M");
    assert.ok(result);
    assert.equal(result.name, "M&M Name");
    assert.equal(result.industry, "Software");
    assert.equal(result.questions.length, 2);
    assert.equal(result.output.symbol, "M&M");

    // Rejects invalid ids, invalid symbols, missing companies
    assert.equal(await readCompanyOutput(root, "../x", "M&M"), null);
    assert.equal(await readCompanyOutput(root, id, "../x"), null);
    assert.equal(await readCompanyOutput(root, id, "UNKNOWN"), null);

    // Rejects unsafe URL scheme inside output.json
    await writeFile(
      path.join(root, id, "M&M", "output.json"),
      JSON.stringify({
        ...fixture,
        sources: [{ id: "s1", url: "javascript:alert(1)", title: "Bad" }],
      })
    );
    assert.equal(await readCompanyOutput(root, id, "M&M"), null);
  });
});

test("a run in the database answers from there alone, so a deleted report does not come back from its files", () => {
  assert.equal(livesOnDisk({ sample: false }), false);
  // Samples and runs made on the command line have only their files.
  assert.equal(livesOnDisk({ sample: true }), true);
  assert.equal(livesOnDisk(null), true);
});
