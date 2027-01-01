/** Saved reports and the prices since. Server only. */
import type { Owner } from "@/lib/accounts/space";
import { prisma } from "@/lib/db";
import { getMarketSeries, getPriceHistory, mapWithConcurrency } from "@/lib/yfinance";
import type { Close } from "./beta";
import type { CompanyResearchView } from "./disk";
import type { Verdict } from "./score-types";
import { HORIZONS, indiaDay, isOver, trackRecord, type TrackRecord, type TrackReport } from "./track-record";

const NIFTY = "^NSEI";
/** Yahoo refuses many requests at once. */
const AT_ONCE = 3;
const DAY_MS = 86_400_000;

export async function readTrackRecord(owner: Owner, now = new Date()): Promise<TrackRecord> {
  const saved = await prisma.pickReport.findMany({
    where: { run: { owner } },
    select: { runId: true, score: true, verdict: true, createdAt: true, report: true, company: { select: { symbol: true, exchange: true } } },
  });
  const today = indiaDay(now);
  const exchanges = new Map(saved.map((r) => [r.company.symbol, r.company.exchange]));
  const reports = saved.map(({ runId, score, verdict, createdAt, report, company }): TrackReport => ({
    runId, symbol: company.symbol, name: (report as unknown as CompanyResearchView).name, verdict: verdict as Verdict, score, date: indiaDay(createdAt),
  }));

  const due = reports.filter((r) => isOver(r.date, HORIZONS[0], today));
  if (!due.length) return trackRecord(reports, new Map(), null, today);

  const oldest = Math.min(...due.map((r) => Date.parse(r.date)));
  const days = Math.ceil((now.getTime() - oldest) / DAY_MS) + 5;
  const nifty = (await getMarketSeries([NIFTY], days))[NIFTY];
  if (!nifty) throw new Error("no Nifty prices");
  const symbols = [...new Set(due.map((r) => r.symbol))];
  const closes = await mapWithConcurrency(symbols, AT_ONCE, async (symbol): Promise<[string, Close[] | null]> => [symbol, await getPriceHistory(symbol, days, exchanges.get(symbol))]);
  return trackRecord(reports, new Map(closes), nifty, today);
}
