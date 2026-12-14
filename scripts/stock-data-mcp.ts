/**
 * Serves the Nebulion stock-data MCP server over stdio.
 * Run from the repo root: node node_modules/tsx/dist/cli.mjs scripts/stock-data-mcp.ts  (or npm run mcp:stock-data)
 */
import { createStockDataServer, quietStdout } from "@/lib/mcp/stock-data/server";

// Before anything can print: stdout belongs to the protocol.
quietStdout();

async function main() {
  const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");
  const yahoo = await import("@/lib/yfinance");
  const server = createStockDataServer({
    getIncomeStatement: yahoo.getIncomeStatement,
    getBalanceSheet: yahoo.getBalanceSheet,
    getCashFlow: yahoo.getCashFlow,
    getFinancialRatios: yahoo.getFinancialRatios,
    getFxRateToInr: yahoo.getFxRateToInr,
    getQuote: yahoo.getQuote,
    getPriceHistory: yahoo.getPriceHistory,
    getPeerComparison: yahoo.getPeerComparison,
    getCompanyNews: yahoo.getCompanyNews,
    getOwnership: yahoo.getOwnership,
    getCompanyInfo: yahoo.getCompanyInfo,
    searchNews: yahoo.searchNews,
  });
  await server.connect(new StdioServerTransport());
}

main().catch((error) => {
  process.stderr.write(`stock-data MCP server failed to start: ${error}\n`);
  process.exit(1);
});
