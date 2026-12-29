import { test } from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createStockDataServer, quietStdout, TOOL_NAMES } from "./server";
import type { StockDataDeps } from "./tools";

function fakeDeps(calls: string[] = []): StockDataDeps {
  const track =
    <T>(name: string, value: T) =>
    async () => {
      calls.push(name);
      return value;
    };
  return {
    getIncomeStatement: track("income", [{ date: "2026-03-31", periodType: "annual", revenue: 1000e7, netIncome: 200e7 }]),
    getBalanceSheet: track("balance", []),
    getCashFlow: track("cashflow", []),
    getFinancialRatios: track("ratios", { peRatio: 20, financialCurrency: "INR" }),
    getFxRateToInr: async () => 1,
    getQuote: track("quote", null),
    getPriceHistory: track("history", []),
    getPeerComparison: track("peers", { companies: [] }),
    getCompanyNews: track("news", []),
    getOwnership: track("ownership", null),
    getCompanyInfo: track("info", null),
    searchNews: track("searchNews", []),
  } as unknown as StockDataDeps;
}

async function connect(deps: StockDataDeps) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createStockDataServer(deps).connect(serverSide);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(clientSide);
  return client;
}

test("lists the six tools with their input schemas", async () => {
  const client = await connect(fakeDeps());
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [...TOOL_NAMES].sort());
  assert.deepEqual(
    [...TOOL_NAMES].sort(),
    ["company_news", "financial_statements", "key_ratios", "ownership", "peer_comparison", "price_performance"]
  );
  const statements = tools.find((t) => t.name === "financial_statements")!;
  assert.deepEqual([...(statements.inputSchema.required ?? [])].sort(), ["period", "statement", "symbol"]);
});

test("a tool call returns the handler's text and its sources as structured content", async () => {
  const client = await connect(fakeDeps());
  const result = await client.callTool({
    name: "financial_statements",
    arguments: { symbol: "TCS", exchange: "NSE", statement: "income", period: "annual" },
  });
  const content = result.content as { type: string; text: string }[];
  assert.match(content[0].text, /₹1,000 Cr/);
  const sources = (result.structuredContent as { sources: { kind: string }[] }).sources;
  assert.equal(sources[0].kind, "data");
});

test("a bad argument is refused by the schema, not passed to Yahoo", async () => {
  const calls: string[] = [];
  const client = await connect(fakeDeps(calls));
  const result = await client.callTool({
    name: "financial_statements",
    arguments: { symbol: "TCS", statement: "profit", period: "annual" },
  });
  assert.equal(result.isError, true);
  assert.deepEqual(calls, []);
});

test("console output goes to stderr so stdout stays protocol-only", () => {
  const written: string[] = [];
  const sink = new Writable({
    write(chunk, _enc, done) {
      written.push(String(chunk));
      done();
    },
  });
  const saved = { log: console.log, info: console.info, warn: console.warn, debug: console.debug };
  try {
    quietStdout(sink);
    console.log("hello from yahoo");
    console.info("info");
  } finally {
    Object.assign(console, saved);
  }
  assert.match(written.join(""), /hello from yahoo/);
  assert.match(written.join(""), /info/);
});

test("research tools are listed only when asked for, and their table reaches the client", async () => {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createStockDataServer(fakeDeps(), { research: true }).connect(serverSide);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(clientSide);
  const names = (await client.listTools()).tools.map((t) => t.name);
  assert.ok(names.includes("market_series") && names.includes("company_profile"));
  const result = await client.callTool({
    name: "financial_statements",
    arguments: { symbol: "TCS", statement: "income", period: "annual" },
  });
  const { sources } = result.structuredContent as { sources: { table: { rows: { id: string; values: object }[] } }[] };
  assert.deepEqual(sources[0].table.rows.find((r) => r.id === "netIncome")?.values, { "2026-03-31": 200 });
});
