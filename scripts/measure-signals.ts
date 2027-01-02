/**
 * How often each signal of the Technical tab came before a better (or worse) three months, on Indian shares. Free: Yahoo prices, no AI.
 * `npx tsx --env-file=.env scripts/measure-signals.ts [--keep FILE]` writes lib/technical/record.json; --keep saves the prices read and uses them again.
 * Companies at every eighth place of our list were used while the rules were chosen, so they are never in here.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { prisma } from "../lib/db";
import { aligned, both, verdictAt } from "../lib/technical/analyse";
import { APART, FIRST, RULES, type Bar, type Side } from "../lib/technical/rules";
import { getMarketSeries, getPriceHistory } from "../lib/yfinance";

const DAYS = 3650;
const HOLDS = [20, 60] as const;
/** Rupees traded a day below which a share could not really be bought. */
const BUSY = 2e7;
/** Everyone's average on a day needs this many companies. */
const CROWD = 30;

interface Kept { nifty: { date: string; close: number }[]; all: Record<string, Bar[]> }
interface Case { quarter: string; ahead: number }

async function read(): Promise<Kept> {
  const rows = await prisma.screenerMetric.findMany({ select: { yahooTicker: true }, orderBy: { marketCap: "desc" } });
  const tickers = rows.filter((_, i) => i % 4 === 2).map((r) => r.yahooTicker);
  const nifty = (await getMarketSeries(["^NSEI"], DAYS))["^NSEI"];
  if (!nifty) throw new Error("No Nifty prices, so strength cannot be measured. Try again later.");
  const all: Record<string, Bar[]> = {};
  let at = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (at < tickers.length) { const t = tickers[at++]; const bars = await getPriceHistory(t, DAYS); if (bars.length) all[t] = bars.map((b) => ({ ...b, volume: b.volume ?? 0 })); }
  }));
  return { nifty, all };
}

async function main() {
  const file = process.argv.includes("--keep") ? process.argv[process.argv.indexOf("--keep") + 1] : null;
  const kept: Kept = file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : await read();
  if (file && !existsSync(file)) writeFileSync(file, JSON.stringify(kept));
  await prisma.$disconnect();

  // A jump no share makes in a day is a split Yahoo missed; it would look like a signal.
  const shares = Object.values(kept.all).filter((b) => b.length > FIRST + 100 && !b.some((x, i) => i > 0 && (x.close < 0.55 * b[i - 1].close || x.close > 2 * b[i - 1].close)));
  const after = (b: Bar[], i: number, hold: number, busy: number[]) => {
    const next = b[i + 1];
    return i + 1 + hold < b.length && next.open > 0 && next.high > next.low && busy[i] >= BUSY ? b[i + 1 + hold].close / next.open - 1 : null;
  };
  const worth = new Map(shares.map((b) => { let sum = 0; return [b, b.map((x, i) => { sum += x.close * x.volume; if (i >= 50) sum -= b[i - 50].close * b[i - 50].volume; return sum / 50; })]; }));

  const crowd = HOLDS.map(() => new Map<string, { sum: number; count: number }>());
  for (const b of shares) for (let i = FIRST; i < b.length; i++) HOLDS.forEach((hold, h) => {
    const move = after(b, i, hold, worth.get(b)!);
    if (move === null) return;
    const day = crowd[h].get(b[i].date) ?? { sum: 0, count: 0 };
    crowd[h].set(b[i].date, { sum: day.sum + move, count: day.count + 1 });
  });
  const cases = new Map<string, Case[][]>();
  const note = (id: string, b: Bar[], i: number) => HOLDS.forEach((hold, h) => {
    const [move, day] = [after(b, i, hold, worth.get(b)!), crowd[h].get(b[i].date)];
    if (move === null || !day || day.count < CROWD) return;
    if (!cases.has(id)) cases.set(id, HOLDS.map(() => []));
    const [year, month] = b[i].date.split("-").map(Number);
    cases.get(id)![h].push({ quarter: `${year}-${Math.ceil(month / 3)}`, ahead: move - day.sum / day.count });
  });

  for (const b of shares) {
    const two = both(b, aligned(b, kept.nifty));
    for (const rule of RULES) {
      const p = two[rule.side as Side];
      let last = -APART;
      for (let i = FIRST; i < b.length; i++) if (i - last >= APART && rule.test(p, i)) { last = i; note(rule.id, b, i); }
    }
    for (let i = FIRST + 20; i < b.length; i += APART) { note(`verdict:${verdictAt(two, i).verdict}`, b, i); note("any", b, i); }
  }

  const mean = (v: number[]) => v.reduce((a, c) => a + c, 0) / v.length;
  const percent = (v: number) => Math.round(v * 1000) / 10;
  /** Cases of one quarter rise and fall together, so each quarter counts once. */
  const steady = (list: Case[]) => {
    const by = Map.groupBy(list, (c) => c.quarter);
    const each = [...by.values()].map((q) => mean(q.map((c) => c.ahead)));
    const middle = mean(each);
    return middle / Math.sqrt(mean(each.map((e) => (e - middle) ** 2)) / (each.length - 1));
  };
  const quarters = [...new Set(cases.get("any")![1].map((c) => c.quarter))].sort((a, b) => a.localeCompare(b));
  const half = quarters[quarters.length >> 1];
  const signals = Object.fromEntries([...cases].map(([id, [month, three]]) => {
    const t = steady(three);
    const [early, late] = [three.filter((c) => c.quarter < half), three.filter((c) => c.quarter >= half)].map((l) => (l.length ? mean(l.map((c) => c.ahead)) : 0));
    // Over 30 rules are tested, so the usual bar of 2 would let one or two through by luck alone.
    const sure = three.length >= 100 && Math.abs(t) >= 2.5 && early * late > 0;
    return [id, { times: three.length, ahead20: percent(mean(month.map((c) => c.ahead))), ahead60: percent(mean(three.map((c) => c.ahead))), beat60: Math.round(mean(three.map((c) => Number(c.ahead > 0))) * 100), early: percent(early), late: percent(late), t: Math.round(t * 10) / 10, sure }];
  }));
  const from = [...crowd[1].keys()].sort((a, b) => a.localeCompare(b))[0].slice(0, 4);
  const to = [...crowd[1].keys()].sort((a, b) => b.localeCompare(a))[0].slice(0, 4);
  writeFileSync("lib/technical/record.json", JSON.stringify({ measured: new Date().toISOString().slice(0, 10), companies: shares.length, from, to, signals }, null, 1) + "\n");
  console.log(`${shares.length} companies of ${Object.keys(kept.all).length} read, ${from}-${to}, halves split at ${half}`);
  console.table(signals);
}
void main();
