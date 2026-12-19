/**
 * The Nebulion stock-data MCP server: Yahoo Finance figures, peers, news and ownership for NSE/BSE companies.
 * Transport-free; scripts/stock-data-mcp.ts serves it over stdio.
 */
import { format } from "node:util";
import type { Writable } from "node:stream";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  companyNews,
  companyProfile,
  financialStatements,
  keyRatios,
  marketSeries,
  ownership,
  peerComparison,
  pricePerformance,
  type StockDataDeps,
  type ToolOutput,
} from "./tools";

export const TOOL_NAMES = [
  "financial_statements",
  "key_ratios",
  "peer_comparison",
  "price_performance",
  "company_news",
  "ownership",
] as const;

const company = {
  symbol: z.string().min(1).describe("NSE or BSE symbol, e.g. TCS or 500325. A .NS or .BO suffix is also accepted."),
  exchange: z.enum(["NSE", "BSE"]).default("NSE").describe("The exchange the symbol is listed on."),
};

const outputSchema = {
  sources: z.array(
    z.object({
      title: z.string(),
      url: z.string(),
      text: z.string(),
      kind: z.enum(["data", "page"]),
      table: z
        .object({
          unit: z.string(),
          rows: z.array(
            z.object({ id: z.string(), label: z.string(), unit: z.string(), values: z.record(z.string(), z.number().nullable()) })
          ),
        })
        .optional(),
    })
  ),
};

function result(out: ToolOutput) {
  return { content: [{ type: "text" as const, text: out.text }], structuredContent: { sources: out.sources } };
}

/** `research` adds the tools only the equity research pipeline uses; the Sentiment agent offers every listed tool to its model. */
export function createStockDataServer(deps: StockDataDeps, { research = false } = {}): McpServer {
  const server = new McpServer({ name: "nebulion-stock-data", version: "1.0.0" });

  server.registerTool(
    "financial_statements",
    {
      description:
        "Income statement, balance sheet or cash flow for an Indian listed company: the newest 8 quarters or 5 years, in ₹ Cr, with margins and year-on-year growth.",
      inputSchema: {
        ...company,
        statement: z.enum(["income", "balance", "cash_flow"]),
        period: z.enum(["annual", "quarterly"]),
      },
      outputSchema,
    },
    async (args) => result(await financialStatements(deps, args))
  );
  server.registerTool(
    "key_ratios",
    {
      description: "Valuation, returns, margins, growth, debt, dividends and analyst targets for one company.",
      inputSchema: company,
      outputSchema,
    },
    async (args) => result(await keyRatios(deps, args))
  );
  server.registerTool(
    "peer_comparison",
    {
      description: "The company beside up to 9 similar companies: market cap, P/E, P/B, ROE, net margin, revenue growth, debt.",
      inputSchema: company,
      outputSchema,
    },
    async (args) => result(await peerComparison(deps, args))
  );
  server.registerTool(
    "price_performance",
    {
      description: "Share-price returns over 1 month to 5 years and the 52-week range.",
      inputSchema: company,
      outputSchema,
    },
    async (args) => result(await pricePerformance(deps, args))
  );
  server.registerTool(
    "company_news",
    {
      description: "Up to 10 recent Yahoo Finance headlines about the company, with dates and links.",
      inputSchema: company,
      outputSchema,
    },
    async (args) => result(await companyNews(deps, args))
  );
  server.registerTool(
    "ownership",
    {
      description: "Promoter/insider and institutional holding. Yahoo has no pledge data.",
      inputSchema: company,
      outputSchema,
    },
    async (args) => result(await ownership(deps, args))
  );
  if (research) {
    server.registerTool(
      "company_profile",
      { description: "Name, sector, industry, business, share price and market capitalisation.", inputSchema: company, outputSchema },
      async (args) => result(await companyProfile(deps, args))
    );
    server.registerTool(
      "market_series",
      { description: "Rupee, crude, indices, US yield and commodities: latest, 3-month and 1-year change.", inputSchema: {}, outputSchema },
      async () => result(await marketSeries(deps))
    );
  }
  return server;
}

/** On stdio, stdout carries the protocol; libraries that print (yahoo-finance2 does) must go to stderr. */
export function quietStdout(stream: Writable = process.stderr): void {
  const write = (...args: unknown[]) => {
    stream.write(`${format(...args)}\n`);
  };
  console.log = write;
  console.info = write;
  console.warn = write;
  console.debug = write;
}
