/** The daily record in the database: one row for each screened company and trading day. Server only. */
import { DAILY_KEYS, recordOf, type DailyRecord } from "./daily-record";
import { prisma } from "./db";
import { Prisma } from "./generated/prisma/client";
import { tradingDay } from "./market-clock";
import { snapshotRowToPeerMetrics } from "./yfinance";

const names = Prisma.raw(DAILY_KEYS.map((k) => `"${k}"`).join(", "));
const types = Prisma.raw(DAILY_KEYS.map((k) => `"${k}" float8`).join(", "));
const replaced = Prisma.raw(DAILY_KEYS.map((k) => `"${k}" = EXCLUDED."${k}"`).join(", "));

/**
 * Keeps today's figures of everyone whose price was read at `pricedAt`. Called after each refresh, so a day is replaced
 * until its close and a server that stops at noon still leaves that day behind. Never throws: the market matters more.
 */
export async function saveDay(marketTimes: (number | undefined)[], pricedAt: Date): Promise<void> {
  try {
    const found = tradingDay(marketTimes.flatMap((t) => (typeof t === "number" ? [new Date(t * 1000)] : [])), Date.now());
    if (!found) throw new Error("Yahoo gave no market time");
    const saved = await prisma.screenerMetric.findMany({ where: { quotesUpdatedAt: pricedAt } });
    if (!saved.length) return;
    const rows = saved.map((row) => {
      const metrics = snapshotRowToPeerMetrics(row);
      return { symbol: row.symbol, ...Object.fromEntries(DAILY_KEYS.map((key) => [key, Number.isFinite(metrics[key]) ? metrics[key] : null])) };
    });
    const day = new Date(`${found.day}T00:00:00Z`);
    const about = { settled: found.settled, savedAt: pricedAt };
    await prisma.$transaction([
      prisma.marketDay.upsert({ where: { day }, create: { day, ...about, companies: rows.length }, update: { ...about, companies: rows.length } }),
      prisma.$executeRaw`
        INSERT INTO "DailyFigure" ("day", "symbol", ${names})
        SELECT ${found.day}::date, "symbol", ${names} FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r("symbol" text, ${types})
        ON CONFLICT ("symbol", "day") DO UPDATE SET ${replaced}`,
    ]);
  } catch (error) {
    console.error("[market] the day's figures were not kept:", error);
  }
}

export async function readRecord(symbol: string): Promise<DailyRecord> {
  const rows = await prisma.dailyFigure.findMany({ where: { symbol }, include: { market: { select: { settled: true } } }, orderBy: { day: "asc" } });
  return recordOf(rows.map(({ day, market, ...values }) => ({ day, settled: market.settled, values })));
}

/** For the control room: how long the record is and how fresh. */
export async function recordStatus() {
  const [days, first, last] = await Promise.all([
    prisma.marketDay.count(),
    prisma.marketDay.findFirst({ orderBy: { day: "asc" } }),
    prisma.marketDay.findFirst({ orderBy: { day: "desc" } }),
  ]);
  return first && last ? { days, since: first.day, last } : null;
}
