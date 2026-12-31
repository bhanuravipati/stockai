/**
 * Saves each screened company's last years (the 3D market's time machine, book value), now rather than at the next weekly read.
 *   npx tsx scripts/fill-history.ts [--limit 20] [--seconds 60]
 * Free Yahoo figures. Only companies without them are read, so it can be stopped and started again.
 */
import "dotenv/config";
import { keepYears, yearlyHistory } from "@/lib/company-history";
import { MADE, type YearlyMetrics } from "@/lib/company-metrics";
import { prisma } from "@/lib/db";
import { fetchPast, mapWithConcurrency } from "@/lib/yfinance";

const number = (name: string) => { const at = process.argv.indexOf(name); return at < 0 ? Infinity : Number(process.argv[at + 1]); };
/** Saved before book value was added to a year, or never. */
const lacks = ({ history }: YearlyMetrics) => !history || history.some((y) => y.length < 7);

async function main() {
  const until = Date.now() + number("--seconds") * 1000;
  const lacking = (await prisma.screenerMetric.findMany({ select: { symbol: true, yahooTicker: true, price: true, marketCap: true, yearly: true }, orderBy: { marketCap: "desc" } }))
    .filter((r) => r.yearly && lacks(r.yearly as YearlyMetrics));
  const rows = Number.isFinite(number("--limit")) ? lacking.slice(0, number("--limit")) : lacking;
  let [done, failed] = [0, 0];
  await mapWithConcurrency(rows, 4, async ({ symbol, yahooTicker, price, marketCap, yearly }) => {
    if (Date.now() > until) return;
    try {
      const saved = yearly as YearlyMetrics;
      const { years, prices, splits } = await fetchPast(yahooTicker);
      const fresh = yearlyHistory(years, prices, { rate: saved.rate ?? null, shares: marketCap && price ? marketCap / price : null, splits });
      const add = { history: keepYears(saved.history, fresh).map((y) => (y.length < 7 ? [...y, null] : y)), ...(saved.made === MADE - 1 && { made: MADE }) };
      await prisma.$executeRaw`UPDATE "ScreenerMetric" SET "yearly" = "yearly" || ${JSON.stringify(add)}::jsonb WHERE "symbol" = ${symbol}`;
      done++;
    } catch {
      failed++;
    }
    if ((done + failed) % 200 === 0) console.log(`${done + failed} of ${rows.length}`);
  });
  console.log(`saved ${done}, no answer for ${failed}, left ${lacking.length - done}`);
  await prisma.$disconnect();
}
main();
