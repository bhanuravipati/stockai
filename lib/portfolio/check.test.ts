import assert from "node:assert/strict";
import { test } from "node:test";
import { runHealthAgent, type AgentInput } from "./agent";
import { checkHealth } from "./check";
import { cleanSymbols, matchCompany } from "./symbols";
import { HealthReport, type AgentOutput } from "./types";

const output: AgentOutput = {
  answers: [
    ...["latest_results", "news_flow", "current_driver", "clean_record", "order_book", "expansion", "vision", "guidance", "world", "india", "policy", "demand", "competition"]
      .map((questionId) => ({ questionId, score: 1 as const, reason: "Good.", sourceIds: ["s1"] })),
    { questionId: "industry_future", score: 2, reason: "Unsourced.", sourceIds: [] },
  ],
  events: [], redFlags: [], gaps: [], removedByReview: 0, model: "m",
  narrative: { headline: null, past: null, now: null, next: null, drivers: [], risks: [], watch: [] },
  sources: [{ id: "s1", url: "https://a.example", title: "A" }],
  usage: { inputTokens: 1, outputTokens: 1, searches: 1 },
};
const figures = {
  sector: null, industry: null, price: 10, marketCap: null, statementRate: 1, headlines: [],
  figures: { fiscal: [], calendar: [], againstNifty: [], peers: [] },
  items: [
    { id: "roe", segment: "fundamentals" as const, label: "ROE", text: "20%", score: 2 as const, sourceIds: ["yahoo"] },
    { id: "debt", segment: "fundamentals" as const, label: "Debt", text: "none", score: null, sourceIds: ["yahoo"] },
  ],
};
const company = { symbol: "ACME", name: "Acme", exchange: "BSE" };

test("a check puts figures and findings into one valid report", async () => {
  let sent: AgentInput | undefined;
  const report = await checkHealth(company, {
    fetchFigures: async () => figures,
    runAgent: async (input) => ((sent = input), output),
    today: () => "2026-12-21",
  });
  assert.equal(HealthReport.safeParse(report).success, true);
  assert.deepEqual(sent?.evidence, [{ id: "roe", text: "ROE: 20%" }]);
  const future = report.segments.find((s) => s.id === "industry")!.items.find((i) => i.id === "industry_future")!;
  assert.equal(future.score, null, "an answer with no source does not count");
  assert.equal(report.sentiment, "very_bullish");
  assert.match(report.sources.at(-1)!.url, /ACME\.BO$/);
});

test("no price stops the check before any AI is paid for", async () => {
  const runAgent = async () => assert.fail("must not run");
  await assert.rejects(checkHealth(company, { fetchFigures: async () => null, runAgent, today: () => "" }), /no price/);
});

test("the agent's failures and unsafe links are refused", async () => {
  const input = {} as AgentInput;
  const say = (stdout: string, code = 0, stderr = "") => async () => ({ code, stdout, stderr });
  await assert.rejects(runHealthAgent(input, undefined, say("", 1, 'PROGRESS {"step":"news"}\nThe health check failed: no credit')), /^Error: The health check failed: no credit$/);
  await assert.rejects(runHealthAgent(input, undefined, say("oops")), /unreadable/);
  const unsafe = { ...output, sources: [{ id: "s1", url: "javascript:alert(1)", title: "A" }] };
  await assert.rejects(runHealthAgent(input, undefined, say(JSON.stringify(unsafe))), /unreadable/);
  assert.equal((await runHealthAgent(input, undefined, say(JSON.stringify(output)))).model, "m");
});

test("symbols are cleaned, and BSE companies are never mistaken for NSE ones", () => {
  assert.deepEqual(cleanSymbols(["tcs.ns", "TCS", " m&m ", "a/b", 5, "500325.BO"]), ["TCS", "M&M", "500325.BO"]);
  const rows = [{ symbol: "ABC", exchange: "NSE" }, { symbol: "XYZ", exchange: "BSE" }];
  assert.equal(matchCompany(rows, "ABC.BO"), null);
  assert.equal(matchCompany(rows, "XYZ.BO")?.symbol, "XYZ");
  assert.equal(matchCompany([{ symbol: "E2E.NS", exchange: "NSE" }], "E2E")?.symbol, "E2E.NS");
});
