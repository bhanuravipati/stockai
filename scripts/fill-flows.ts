/**
 * Saves where each screened company's money went (lib/money-flow.ts) and the banks' own figures, now rather than at the next weekly read.
 *   npx tsx scripts/fill-flows.ts [--limit 20] [--seconds 60]
 * Free Yahoo figures. Only companies without them are read, so it can be stopped and started again.
 */
import "dotenv/config";
import { isLender, MADE, yearlyMetrics, type YearlyMetrics } from "@/lib/company-metrics";
import { prisma } from "@/lib/db";
import { flowsOf } from "@/lib/money-flow";
import { fetchYears, mapWithConcurrency } from "@/lib/yfinance";

const number = (name: string) => { const at = process.argv.indexOf(name); return at < 0 ? Infinity : Number(process.argv[at + 1]); };

async function main() {
  const until = Date.now() + number("--seconds") * 1000;
  const lacking = (await prisma.screenerMetric.findMany({ select: { symbol: true, yahooTicker: true, sector: true, industry: true, yearly: true }, orderBy: { marketCap: "desc" } }))
    .filter((r) => r.yearly && !(r.yearly as YearlyMetrics).flows);
  const rows = Number.isFinite(number("--limit")) ? lacking.slice(0, number("--limit")) : lacking;
  let [done, failed] = [0, 0];
  await mapWithConcurrency(rows, 8, async ({ symbol, yahooTicker, sector, industry, yearly }) => {
    if (Date.now() > until) return;
    try {
      const years = await fetchYears(yahooTicker);
      const saved = yearly as YearlyMetrics;
      const how = { lender: isLender(sector, industry), rate: saved.rate ?? null };
      // Only figures not saved yet: the rest was read with the past prices, on one day.
      const fresh = Object.fromEntries(Object.entries(yearlyMetrics(years, how)).filter(([key]) => !(key in saved)));
      const add = { ...fresh, flows: flowsOf(years, how), ...(saved.made === MADE - 1 && { made: MADE }) };
      await prisma.$executeRaw`UPDATE "ScreenerMetric" SET "yearly" = "yearly" || ${JSON.stringify(add)}::jsonb WHERE "symbol" = ${symbol}`;
      done++;
    } catch {
      failed++;
    }
  });
  console.log(`saved ${done}, no answer for ${failed}, left ${lacking.length - done}`);
  await prisma.$disconnect();
}
main();
