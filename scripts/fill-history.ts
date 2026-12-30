/**
 * Saves each screened company's last years for the 3D market's time machine, now rather than at the next weekly read.
 *   npx tsx scripts/fill-history.ts [--limit 20]
 * Free Yahoo figures. Only companies without them are read, so it can be stopped and started again.
 */
import "dotenv/config";
import { yearlyHistory } from "@/lib/company-history";
import type { YearlyMetrics } from "@/lib/company-metrics";
import { prisma } from "@/lib/db";
import { fetchPast, mapWithConcurrency } from "@/lib/yfinance";

async function main() {
  const at = process.argv.indexOf("--limit");
  const rows = (await prisma.screenerMetric.findMany({ select: { symbol: true, yahooTicker: true, price: true, marketCap: true, yearly: true }, orderBy: { marketCap: "desc" } }))
    .filter((r) => r.yearly && !(r.yearly as YearlyMetrics).history)
    .slice(0, at < 0 ? undefined : Number(process.argv[at + 1]));
  let [done, failed] = [0, 0];
  await mapWithConcurrency(rows, 4, async ({ symbol, yahooTicker, price, marketCap, yearly }) => {
    try {
      const { years, prices } = await fetchPast(yahooTicker);
      const history = yearlyHistory(years, prices, { rate: (yearly as YearlyMetrics).rate ?? null, shares: marketCap && price ? marketCap / price : null });
      await prisma.$executeRaw`UPDATE "ScreenerMetric" SET "yearly" = "yearly" || jsonb_build_object('history', ${JSON.stringify(history)}::jsonb) WHERE "symbol" = ${symbol}`;
      done++;
    } catch {
      failed++;
    }
    if ((done + failed) % 200 === 0) console.log(`${done + failed} of ${rows.length}`);
  });
  console.log(`saved ${done}, no answer for ${failed}`);
  await prisma.$disconnect();
}
main();
