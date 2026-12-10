import { test } from "node:test";
import assert from "node:assert/strict";
import type Anthropic from "@anthropic-ai/sdk";
import { collectSources, runResearch } from "./research";

const input = { companyName: "Tata Consultancy Services", symbol: "TCS", exchange: "NSE", today: "2026-12-10" };
const hit = (url: string) => ({
  type: "web_search_tool_result",
  content: [{ type: "web_search_result", url, title: url }],
});

/** Stands in for the network only: `turns` are the research replies, `parsed` the extraction. */
function fakeClient(turns: { stop_reason: string; content: unknown[] }[], parsed?: unknown) {
  const queue = [...turns];
  const reply = () => ({ ...queue.shift()!, model: "claude-opus-5-5", usage: { input_tokens: 1, output_tokens: 1 } });
  return {
    beta: { messages: { stream: () => ({ finalMessage: async () => reply() }) } },
    messages: {
      parse: async () => ({ parsed_output: parsed, stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }),
    },
  } as unknown as Anthropic;
}

test("collectSources dedupes and skips errors and non-http links", () => {
  const s = collectSources([
    hit("https://a.com"),
    hit("https://a.com"),
    hit("javascript:alert(1)"),
    { type: "web_search_tool_result", content: { error_code: "unavailable" } },
  ]);
  assert.deepEqual(s, [{ id: "s1", url: "https://a.com", title: "https://a.com" }]);
});

test("resumes a paused turn and returns clamped answers", async () => {
  const client = fakeClient(
    [
      { stop_reason: "pause_turn", content: [hit("https://a.com")] },
      { stop_reason: "end_turn", content: [{ type: "text", text: "notes" }] },
    ],
    {
      answers: [{ questionId: "policy_support", score: 7, reason: "r", sourceIds: ["s1"] }],
      redFlags: [],
      changeTriggers: [],
    }
  );
  const r = await runResearch(input, client);
  assert.equal(r.answers[0].score, 2);
  assert.equal(r.sources.length, 1);
});

test("cited sentences reach the extraction step tagged with their source id", async () => {
  const cited = { type: "text", text: "Orders rose.", citations: [{ url: "https://b.com" }] };
  const client = fakeClient(
    [{ stop_reason: "end_turn", content: [hit("https://a.com"), hit("https://b.com"), cited] }],
    { answers: [], redFlags: [], changeTriggers: [] }
  );
  let prompt = "";
  const parse = client.messages.parse.bind(client.messages);
  client.messages.parse = ((params: { messages: { content: string }[] }) => {
    prompt = params.messages[0].content;
    return parse(params as never);
  }) as never;
  await runResearch(input, client);
  assert.match(prompt, /Orders rose\. \[s2\]/);
});

test("no search results is an error", async () => {
  const client = fakeClient([{ stop_reason: "end_turn", content: [{ type: "text", text: "notes" }] }]);
  await assert.rejects(runResearch(input, client), /no search results/i);
});

test("refusal is an error", async () => {
  const client = fakeClient([{ stop_reason: "refusal", content: [] }]);
  await assert.rejects(runResearch(input, client), /declined/i);
});
