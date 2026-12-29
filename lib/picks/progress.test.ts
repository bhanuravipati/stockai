import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePickLine, parsePickLog, PICK_STEPS } from "./progress";

test("parses every valid step and state for a company", () => {
  for (const step of PICK_STEPS) {
    assert.deepEqual(
      parsePickLine(`PROGRESS {"company":"M&M","step":"${step}","state":"working"}`),
      { company: "M&M", step, state: "working" }
    );
    assert.deepEqual(
      parsePickLine(`PROGRESS {"company":"ABC","step":"${step}","state":"done"}`),
      { company: "ABC", step, state: "done" }
    );
  }
});

test("parses failed lines with and without an error message", () => {
  assert.deepEqual(
    parsePickLine('PROGRESS {"company":"ABC","step":"output","state":"failed","error":"Timed out."}'),
    { company: "ABC", step: "output", state: "failed", error: "Timed out." }
  );
  assert.deepEqual(
    parsePickLine('PROGRESS {"company":"ABC","step":"team","state":"failed"}'),
    { company: "ABC", step: "team", state: "failed" }
  );
});

test("allows briefs lines with no company or null company", () => {
  assert.deepEqual(
    parsePickLine('PROGRESS {"step":"briefs","state":"working"}'),
    { company: null, step: "briefs", state: "working" }
  );
  assert.deepEqual(
    parsePickLine('PROGRESS {"company":null,"step":"briefs","state":"done"}'),
    { company: null, step: "briefs", state: "done" }
  );
  assert.deepEqual(
    parsePickLine('PROGRESS {"company":"economy","step":"briefs","state":"done"}'),
    { company: "economy", step: "briefs", state: "done" }
  );
});

test("rejects non-briefs lines missing a company", () => {
  assert.equal(parsePickLine('PROGRESS {"step":"team","state":"working"}'), null);
  assert.equal(parsePickLine('PROGRESS {"company":null,"step":"output","state":"done"}'), null);
  assert.equal(parsePickLine('PROGRESS {"company":"","step":"documents","state":"done"}'), null);
});

test("rejects unknown steps, unknown states, and junk without throwing", () => {
  const bad = [
    "",
    "hello world",
    "PROGRESS ",
    "PROGRESS not-json",
    "PROGRESS null",
    "PROGRESS []",
    'PROGRESS {"company":"ABC","step":"unknown","state":"working"}',
    'PROGRESS {"company":"ABC","step":"team","state":"running"}',
    'PROGRESS {"company":123,"step":"team","state":"working"}',
    'PROGRESS {"company":"ABC","step":"output","state":"failed","error":42}',
  ];
  for (const line of bad) {
    assert.equal(parsePickLine(line), null, `expected null for ${JSON.stringify(line)}`);
  }
});

test("reads log lines, and never takes one for a change of step", () => {
  const line = 'PROGRESS {"company":"ABC","step":"team","log":{"kind":"search","text":"Searching the web: ABC orders"}}';
  assert.deepEqual(parsePickLog(line), { company: "ABC", step: "team", kind: "search", text: "Searching the web: ABC orders" });
  assert.equal(parsePickLine(line), null);
  assert.equal(parsePickLog('PROGRESS {"company":"ABC","step":"team","state":"done"}'), null);
  assert.equal(parsePickLog('PROGRESS {"step":"team","log":{"kind":"other","text":"x"}}'), null);
  assert.equal(parsePickLog("PROGRESS null"), null);
});
