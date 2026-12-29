import assert from "node:assert/strict";
import { test } from "node:test";
import { AskRequest, history, markQuote, sourceLabel, type Exchange } from "./ask-types";

const exchange = (n: number, answer = `answer ${n}`): Exchange => ({
  id: String(n), question: `question ${n}`,
  reply: { message: null, leftOut: [], companies: [{ symbol: "AAA", name: "A", parts: [{ question: "q", status: answer ? "answered" : "none", answer, quotes: [], missing: "", notes: [], words: [] }] }] },
});

test("a file name gives way to what the document is", () => {
  assert.equal(sourceLabel({ title: "cdsl_annual.pdf, FY26, page 142 (standalone accounts)", kind: "annual_report" }), "Annual report, FY26, page 142 (standalone accounts)");
  assert.equal(sourceLabel({ title: "Annual Report, FY26, page 9", kind: "annual_report" }), "Annual Report, FY26, page 9");
});

test("a quote is found across line breaks and other dashes, and special signs do no harm", () => {
  assert.deepEqual(markQuote("Our order\nbook – 9.3 GW, up", "order book - 9.3 GW"), ["Our ", "order\nbook – 9.3 GW", ", up"]);
  assert.deepEqual(markQuote("Cost (₹ in crore) [net]*", "cost (₹ in crore) [net]"), ["", "Cost (₹ in crore) [net", "]*"]);
  assert.equal(markQuote("Something else", "order book"), null);
  assert.equal(markQuote("Something", "—"), null);
});

test("only the last three exchanges go along, cut to what the server takes", () => {
  const sent = history([1, 2, 3, 4].map((n) => exchange(n, n === 4 ? "x".repeat(5000) : undefined)));
  assert.deepEqual(sent.map((e) => e.question), ["question 2", "question 3", "question 4"]);
  assert.equal(sent[0].answer, "AAA: answer 2");
  assert.ok(AskRequest.safeParse({ question: "And last year?", companies: ["AAA"], history: sent }).success);
  assert.equal(history([exchange(1, "")])[0].answer, "AAA: not found");
});

test("an empty or very long question is refused", () => {
  for (const question of ["  ", "x".repeat(501)]) assert.ok(!AskRequest.safeParse({ question, companies: ["AAA"], history: [] }).success);
});

test("advice said beside the facts does not push the facts out of the history", () => {
  const both = exchange(1);
  both.reply.message = "No advice.";
  assert.equal(history([both])[0].answer, "AAA: answer 1\nNo advice.");
  assert.equal(history([{ ...both, reply: { ...both.reply, companies: [] } }])[0].answer, "No advice.");
});
