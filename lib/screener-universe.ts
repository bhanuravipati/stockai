/**
 * The saved market: `Listing` holds every listed company for search, `ScreenerMetric` the companies worth Rs 500 Cr or
 * more with all their figures, for screens. Both are served from memory, so no request waits for Yahoo. Server only.
 *
 * Three refreshes, run by `refreshIfDue` on the market clock:
 * - "quotes": one read of Yahoo's list, prices only. Every 15 minutes while the market is open.
 * - "full":   the list, then each company's figures. After each close.
 * - "growth": the last quarters and daily prices (the `recent` metrics), and once a week each company's yearly statements
 *             and past prices (the `yearly` metrics). After the full one. Then what needs everyone at once: ranks and industries.
 * The first two also keep the day in the daily record (`daily-record-store.ts`).
 */
import { keepYears, type YearFigures } from "./company-history";
import type { Flow } from "./money-flow";
import { saveDay } from "./daily-record-store";
import { prisma } from "./db";
import type { Prisma } from "./generated/prisma/client";
import { buildIndex, pickCompanies, screened, type ListingIndex } from "./listings";
import { closeMissed, lastClose, quotesDue } from "./market-clock";
import { placesAmongAll, readAgain, type YearlyMetrics } from "./company-metrics";
import { PEER_COLUMNS } from "./peer-columns";
import {
  assemblePeerMetrics,
  fetchMarketList,
  fetchPeerQuoteSummary,
  fetchNiftyGrowth,
  fetchPast,
  fetchNiftyYear,
  fetchRecent,
  fetchSectors,
  mapWithConcurrency,
  metricsFromPast,
  metricsFromRecent,
  quarterlyGrowth,
  snapshotRowToPeerMetrics,
  type PeerFetchResult,
} from "./yfinance";

export type RefreshMode = "full" | "quotes" | "growth";

export interface RefreshResult {
  ok: boolean;
  mode: RefreshMode;
  /** Set (with a reason) when the run did nothing. */
  skipped?: string;
  listed?: number;
  upserted?: number;
  updated?: number;
  failed?: number;
  durationMs: number;
}
type Outcome = Omit<RefreshResult, "durationMs" | "mode">;

/** Companies at a time: 8 requests in all, or 16 when a company's past is read as well. */
const SUMMARY_CONCURRENCY = 8;
const GROWTH_CONCURRENCY = 4;
/** Postgres takes 65,535 values in one statement, and a company has about 45. */
const SAVE_AT_ONCE = 500;
const FULL_REFRESH_MIN_INTERVAL_MS = 10 * 60 * 1000;
/** Hosted functions stop at 300 seconds. What is left is done by the next run. */
const GROWTH_BUDGET_MS = 240 * 1000;
/** A few companies never answer. They alone are no reason to run again. */
const GROWTH_LEFTOVER = 0.05;
/** Columns the growth step fills. */
const GROWTH_KEYS: ReadonlySet<string> = new Set(["salesVarQoQ", "profitVarQoQ", "operatingCashFlow", "freeCashFlow"]);

const RECENT_KEYS: ReadonlySet<string> = new Set(["strength", ...PEER_COLUMNS.filter((c) => c.from === "recent").map((c) => c.key)]);

export interface Universe {
  /** Largest first. */
  rows: PeerFetchResult[];
  /** When the figures were last read, and the prices. */
  dataAsOf: Date | null;
  pricesAsOf: Date | null;
}

/** Reads once, then answers from memory. After a minute the old answer is still given while a new one is read. */
interface Held<T> { value?: T; readAt: number; reading?: Promise<T> }
const HOLD_MS = 60 * 1000;

// On globalThis: the timer, the routes and a dev reload each get their own copy of this module.
const shared = globalThis as unknown as { market?: { universe: Held<Universe>; index: Held<ListingIndex>; history?: Held<Record<string, YearFigures[]>>; flows?: Held<Record<string, Flow[]>>; refreshing: boolean } };
const market = (shared.market ??= { universe: { readAt: 0 }, index: { readAt: 0 }, refreshing: false });

async function held<T>(slot: Held<T>, read: () => Promise<T>): Promise<T> {
  if (slot.value !== undefined && Date.now() - slot.readAt < HOLD_MS) return slot.value;
  slot.reading ??= read()
    .then((value) => {
      slot.value = value;
      slot.readAt = Date.now();
      return value;
    })
    .finally(() => { slot.reading = undefined; });
  if (slot.value === undefined) return slot.reading;
  slot.reading.catch((error) => console.error("[market] reading the saved market failed:", error));
  return slot.value;
}
const newest = (dates: (Date | null)[]) => dates.reduce((a, b) => (!a || (b && b > a) ? b : a), null);

export const readUniverse = (): Promise<Universe> =>
  held(market.universe, async () => {
    const saved = await prisma.screenerMetric.findMany({ orderBy: { marketCap: { sort: "desc", nulls: "last" } } });
    return {
      rows: saved.map(snapshotRowToPeerMetrics),
      dataAsOf: newest(saved.map((r) => r.fundamentalsUpdatedAt)),
      pricesAsOf: newest(saved.map((r) => r.quotesUpdatedAt)),
    };
  });

/** Each company's last years. Read only for the time machine and book value, so it is not held with the rest until someone opens these. */
export const readHistory = (): Promise<Record<string, YearFigures[]>> =>
  held((market.history ??= { readAt: 0 }), async () => {
    const rows = await prisma.$queryRaw<{ symbol: string; history: YearFigures[] }[]>`SELECT "symbol", "yearly"->'history' AS history FROM "ScreenerMetric" WHERE jsonb_array_length("yearly"->'history') > 0`;
    return Object.fromEntries(rows.map((r) => [r.symbol, r.history]));
  });
/** Where every ₹100 went, year by year, for everyone it is known of. */
export const readFlows = (): Promise<Record<string, Flow[]>> =>
  held((market.flows ??= { readAt: 0 }), async () => {
    const rows = await prisma.$queryRaw<{ symbol: string; flows: Flow[] }[]>`SELECT "symbol", "yearly"->'flows' AS flows FROM "ScreenerMetric" WHERE jsonb_array_length("yearly"->'flows') > 0`;
    return Object.fromEntries(rows.map((r) => [r.symbol, r.flows]));
  });

export const readListings = (): Promise<ListingIndex> => held(market.index, async () => buildIndex(await prisma.listing.findMany()));

export async function refreshUniverse(mode: RefreshMode): Promise<RefreshResult> {
  const startedAt = Date.now();
  if (market.refreshing) return { ok: true, mode, skipped: "another refresh is already running", durationMs: 0 };
  market.refreshing = true;
  try {
    const outcome = await (mode === "full" ? refreshAll() : mode === "quotes" ? refreshQuotes() : refreshGrowth());
    market.universe.readAt = 0;
    void readUniverse().catch(() => {}); // the new figures are ready for the next visitor
    return { mode, ...outcome, durationMs: Date.now() - startedAt };
  } finally {
    market.refreshing = false;
  }
}

/** What the market clock asks for now, if anything. Decided from the saved times, so a restart or a missed run is made up for. */
export async function dueRefresh(now = Date.now()): Promise<RefreshMode | null> {
  const [{ _max, _count }, oldGrowth, listed] = await Promise.all([
    prisma.screenerMetric.aggregate({ _max: { fundamentalsUpdatedAt: true, quotesUpdatedAt: true }, _count: true }),
    prisma.screenerMetric.count({ where: growthMissing(now) }),
    prisma.listing.count(),
  ]);
  if (!listed || closeMissed(_max.fundamentalsUpdatedAt, now)) return "full";
  if (quotesDue(_max.quotesUpdatedAt, now)) return "quotes";
  return oldGrowth > _count * GROWTH_LEFTOVER ? "growth" : null;
}
const growthMissing = (now: number) => ({ OR: [{ growthUpdatedAt: null }, { growthUpdatedAt: { lt: new Date(lastClose(now)) } }] });

/** For the timer, the daily job and page visits. Never throws. */
export async function refreshIfDue(): Promise<RefreshResult | null> {
  if (market.refreshing) return null;
  try {
    const mode = await dueRefresh();
    if (!mode) return null;
    const result = await refreshUniverse(mode);
    if (!result.skipped) console.log("[market] refreshed", JSON.stringify(result));
    return result;
  } catch (error) {
    console.error("[market] refresh failed, the saved figures stay:", error);
    return null;
  }
}

/** The figures to save, null where Yahoo has none. */
function figures(metrics: PeerFetchResult): Record<string, number | null> {
  return Object.fromEntries(PEER_COLUMNS.filter((c) => !c.from && !GROWTH_KEYS.has(c.key)).map(({ key }) => [key, known(metrics[key])]));
}
/** Those kept together in one JSON column. */
function summaryFigures(metrics: PeerFetchResult): Record<string, number> {
  return Object.fromEntries(PEER_COLUMNS.filter((c) => c.from === "summary").flatMap(({ key }) => { const v = known(metrics[key]); return v === null ? [] : [[key, v]]; }));
}
const known = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

async function refreshAll(): Promise<Outcome> {
  const { _max } = await prisma.screenerMetric.aggregate({ _max: { fundamentalsUpdatedAt: true } });
  const last = _max.fundamentalsUpdatedAt;
  if (last && Date.now() - last.getTime() < FULL_REFRESH_MIN_INTERVAL_MS && (await prisma.listing.count())) {
    return { ok: true, skipped: "everything was refreshed within the last 10 minutes" };
  }

  // A short list throws here, before anything saved is touched.
  const list = await fetchMarketList();
  const companies = pickCompanies(list, await fetchSectors());
  await prisma.$transaction([
    prisma.listing.deleteMany(),
    prisma.listing.createMany({ data: companies.map((c) => c.listing) }),
  ]);
  market.index.readAt = 0;
  void readListings().catch(() => {});

  const wanted = screened(companies);
  const now = new Date();
  const read = await mapWithConcurrency(wanted, SUMMARY_CONCURRENCY, async ({ listing, row }) => {
    const summary = await fetchPeerQuoteSummary(row.symbol).catch(() => null);
    // No answer: the figures saved before stay, rather than being emptied.
    const metrics = summary && (await assemblePeerMetrics(row.symbol, row, summary));
    return metrics && { listing, metrics };
  });
  const found = read.filter((r) => r !== null);
  if (found.length < wanted.length / 2) throw new Error(`Yahoo gave figures for only ${found.length} of ${wanted.length} companies`);

  // Saved whole, in one step: nobody sees half a list, and one write is much faster than 2,000.
  const before = new Map((await prisma.screenerMetric.findMany()).map((r) => [r.symbol, r]));
  const fresh = new Map(found.map((f) => [f.listing.symbol, f]));
  const rows = wanted.flatMap(({ listing }): Prisma.ScreenerMetricCreateManyInput[] => {
    const old = before.get(listing.symbol);
    const got = fresh.get(listing.symbol);
    // An empty JSON column is read as null, but is written by leaving it out.
    const kept = { yearly: old?.yearly ?? undefined };
    if (!got) return old ? [{ ...old, ...kept, summary: old.summary ?? undefined }] : [];
    return [{
      symbol: listing.symbol, yahooTicker: listing.yahooTicker, name: listing.name,
      sector: got.metrics.sector ?? listing.sector, industry: got.metrics.industry ?? null,
      ...figures(got.metrics), summary: summaryFigures(got.metrics), statementRate: got.metrics.statementRate, ...kept, fundamentalsUpdatedAt: now, quotesUpdatedAt: now,
      salesVarQoQ: old?.salesVarQoQ, profitVarQoQ: old?.profitVarQoQ,
      operatingCashFlow: old?.operatingCashFlow, freeCashFlow: old?.freeCashFlow, growthUpdatedAt: old?.growthUpdatedAt,
    }];
  });
  const parts = Array.from({ length: Math.ceil(rows.length / SAVE_AT_ONCE) }, (_, i) => rows.slice(i * SAVE_AT_ONCE, (i + 1) * SAVE_AT_ONCE));
  await prisma.$transaction([prisma.screenerMetric.deleteMany(), ...parts.map((data) => prisma.screenerMetric.createMany({ data }))]);
  await savePlaces();
  await saveDay(list.map((q) => q.regularMarketTime), now);
  return { ok: true, listed: companies.length, upserted: found.length, failed: wanted.length - found.length };
}

/** Prices for every screened company in one statement. */
async function refreshQuotes(): Promise<Outcome> {
  const list = await fetchMarketList();
  const now = new Date();
  const quotes = list
    .filter((q) => q.regularMarketPrice != null && (q.marketCap ?? 0) > 0)
    .map((q) => ({
      ticker: q.symbol, price: q.regularMarketPrice, change: q.regularMarketChangePercent ?? null, cap: q.marketCap,
      high: q.fiftyTwoWeekHigh ?? null, low: q.fiftyTwoWeekLow ?? null, pe: q.trailingPE ?? null, eps: q.epsTrailingTwelveMonths ?? null,
    }));
  const updated = await prisma.$executeRaw`
    UPDATE "ScreenerMetric" m
    SET "price" = q.price, "changePercent" = q.change, "marketCap" = q.cap, "fiftyTwoWeekHigh" = COALESCE(q.high, m."fiftyTwoWeekHigh"),
        "fiftyTwoWeekLow" = COALESCE(q.low, m."fiftyTwoWeekLow"), "peRatio" = q.pe, "trailingEps" = COALESCE(q.eps, m."trailingEps"),
        "quotesUpdatedAt" = ${now}
    FROM jsonb_to_recordset(${JSON.stringify(quotes)}::jsonb)
      AS q(ticker text, price float8, change float8, cap float8, high float8, low float8, pe float8, eps float8)
    WHERE m."yahooTicker" = q.ticker`;
  await saveDay(list.map((q) => q.regularMarketTime), now);
  return { ok: true, updated };
}

/** A place among all the others, so it is worked out for everyone at once. */
const PLACES = ["magicRank", "relativeStrength", "industryPe", "industryPb", "industrySalesShare"];
async function savePlaces(): Promise<void> {
  const rows = (await prisma.screenerMetric.findMany()).map((r) => ({ ...snapshotRowToPeerMetrics(r), strength: (r.yearly as YearlyMetrics | null)?.strength }));
  const places = [...placesAmongAll(rows)].map(([symbol, found]) => ({ symbol, found }));
  await prisma.$executeRaw`
    UPDATE "ScreenerMetric" m
    SET "yearly" = (m."yearly" - ${PLACES}::text[]) || r.found
    FROM jsonb_to_recordset(${JSON.stringify(places)}::jsonb) AS r(symbol text, found jsonb)
    WHERE m."symbol" = r.symbol AND m."yearly" IS NOT NULL`;
}

/** Oldest first, so a run that stops at its time limit is carried on by the next. */
async function refreshGrowth(): Promise<Outcome> {
  const stopAt = Date.now() + GROWTH_BUDGET_MS;
  const rows = await prisma.screenerMetric.findMany({
    where: growthMissing(Date.now()),
    orderBy: { growthUpdatedAt: { sort: "asc", nulls: "first" } },
    select: { symbol: true, yahooTicker: true, sector: true, industry: true, marketCap: true, peRatio: true, statementRate: true, price: true, yearly: true },
  });
  const [nifty3y, nifty1y] = rows.length ? await Promise.all([fetchNiftyGrowth(), fetchNiftyYear()]) : [null, null];
  let failed = 0;
  let updated = 0;
  await mapWithConcurrency(rows, GROWTH_CONCURRENCY, async ({ symbol, yahooTicker, sector, industry, marketCap, peRatio, statementRate, price, yearly: saved }) => {
    if (Date.now() > stopAt) return;
    try {
      const [recent, past] = await Promise.all([
        fetchRecent(yahooTicker),
        readAgain(saved as YearlyMetrics | null, price) ? fetchPast(yahooTicker) : null,
      ]);
      let more = {};
      let kept = saved as YearlyMetrics | null;
      if (past) {
        const { operatingCashFlow = null, freeCashFlow = null, ...yearly } = metricsFromPast(past, {
          sector: sector ?? undefined, industry: industry ?? undefined, price: price ?? undefined, marketCap: marketCap ?? undefined, peRatio: peRatio ?? undefined, statementRate, nifty3y,
        });
        more = { operatingCashFlow, freeCashFlow };
        kept = { ...yearly, history: keepYears(kept?.history, yearly.history ?? []) };
      }
      // Last time's go first, so that one Yahoo no longer supports does not stay for ever.
      const steady = Object.fromEntries(Object.entries(kept ?? {}).filter(([key]) => !RECENT_KEYS.has(key)));
      const yearly = { ...steady, ...metricsFromRecent(recent, { rate: kept?.rate ?? null, nifty1y }) };
      await prisma.screenerMetric.updateMany({ where: { symbol }, data: { ...quarterlyGrowth(recent.quarters), ...more, yearly, growthUpdatedAt: new Date() } });
      updated++;
    } catch {
      failed++;
    }
  });
  if (updated) await savePlaces();
  return { ok: true, updated, failed };
}
