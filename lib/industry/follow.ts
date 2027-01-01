/** Following ₹100 through a company: which coins go where, what is usual, and what stands out. Pure and client-safe. */
import type { Flow } from "../money-flow";
import { playbookOf, stopsFor, wordFor, type Playbook, type Stop } from "./playbooks";

interface Company { symbol: string; name: string; industry?: string | null; marketCap?: number }
export type Flows = Record<string, Flow[]>;

/** Companies laid out unlike their trade cannot be set beside it: a lender whose interest hides in its costs, for one. */
export const fits = (flow: Flow, book: Playbook) => flow.bank === !!book.bank;
export const flowIn = (flows: Flow[] | undefined, year: number | null) => (year === null ? flows?.at(-1) : flows?.find((f) => f.year === year));
export const amountAt = (flow: Flow, stop: Stop): number | null => (stop === "running" && flow.bank ? Math.round((flow.running + flow.wear) * 10) / 10 : flow[stop]);

/** The trades among these companies, those with most of them first. */
export function tradesIn(companies: Company[], flows: Flows): { book: Playbook; count: number }[] {
  const counts = new Map<Playbook, number>();
  for (const c of companies) {
    const book = playbookOf(c.industry);
    const flow = flows[c.symbol]?.at(-1);
    if (book && flow && fits(flow, book)) counts.set(book, (counts.get(book) ?? 0) + 1);
  }
  return [...counts].map(([book, count]) => ({ book, count })).sort((a, b) => b.count - a.count);
}

const middle = (list: number[]) => { const s = [...list].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export type Usual = Partial<Record<Stop, number>>;
const LEAST_FOR_USUAL = 5;
/** The middle company at each stop. Middles need not add up to 100. */
export function usualOf(flows: Flow[], book: Playbook): Usual {
  return Object.fromEntries(stopsFor(book).flatMap((stop) => {
    const known = flows.map((f) => amountAt(f, stop)).filter((v) => v !== null);
    return known.length < LEAST_FOR_USUAL ? [] : [[stop, middle(known)]];
  }));
}

/** Whole coins that add up to 100 (and what was lost on top, after a loss), by largest remainder. */
export function coinsOf(flow: Flow, book: Playbook): Record<string, number> {
  const parts = stopsFor(book).map((stop) => ({ stop, v: Math.max(0, amountAt(flow, stop) ?? 0) }));
  const total = Math.round(100 + Math.max(0, -flow.kept));
  const sum = parts.reduce((t, p) => t + p.v, 0) || 1;
  const exact = parts.map((p) => ({ ...p, v: (p.v / sum) * total }));
  const coins = Object.fromEntries(exact.map((p) => [p.stop, Math.floor(p.v)]));
  let left = total - Object.values(coins).reduce((t, n) => t + n, 0);
  for (const p of exact.sort((a, b) => (b.v % 1) - (a.v % 1))) { if (left <= 0) break; coins[p.stop]++; left--; }
  return coins;
}

export const rupees = (v: number) => `₹${Math.abs(v) < 10 && v % 1 ? Math.abs(v).toFixed(1) : Math.round(Math.abs(v))}`;
/** A gap smaller than this many rupees is not worth a sentence. */
const WORTH_SAYING = 1;
const MUCH_OTHER = 20;
/** What it kept may not come again: too much came from outside its trade. */
export const isOdd = (flow: Flow) => flow.other >= MUCH_OTHER;

/** What a person should see, in a sentence or two: what it keeps, and the cost that sets it apart most. */
export function said(flow: Flow, usual: Usual, book: Playbook, name: string): string {
  const [kept, typical] = [flow.kept, usual.kept];
  const first = kept < 0 ? `${name} spent ${rupees(100 - kept)} for every ₹100 that came in, a loss of ${rupees(kept)}` : `${name} keeps ${rupees(kept)} of every ₹100`;
  const parts = [`${first}${typical === undefined ? "" : typical < 0 ? `; the usual ${book.one} here makes a loss` : `; the usual ${book.one} here keeps ${rupees(typical)}`}.`];
  const gaps = stopsFor(book).filter((s) => s !== "kept" && s !== "tax").flatMap((stop) => { const v = amountAt(flow, stop); const u = usual[stop]; return v === null || u === undefined ? [] : [{ stop, gap: v - u }]; });
  const better = typical !== undefined && kept >= typical;
  // The cost that explains the result: a saving when it keeps more, a burden when it keeps less.
  const cause = gaps.filter((g) => (better ? g.gap < 0 : g.gap > 0)).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))[0];
  if (cause && Math.abs(cause.gap) >= WORTH_SAYING) parts.push(`The biggest difference is “${wordFor(book, cause.stop)}”: ${rupees(cause.gap)} ${cause.gap < 0 ? "less" : "more"} than usual.`);
  if (isOdd(flow)) parts.push(`Take care: ${rupees(flow.other)} of its ₹100 did not come from its own trade, such as a one-off gain.`);
  if (flow.insurer) parts.push("It owns an insurer, so its running costs include insurance claims.");
  if (book.bank && flow.badLoans === null) parts.push("What it set aside for bad loans is not told apart, and sits in its running costs.");
  return parts.join(" ");
}

/** Its best and worst year by what it kept. Null with fewer than three years. */
export function swing(flows: Flow[]): { best: Flow; worst: Flow } | null {
  if (flows.length < 3) return null;
  const order = [...flows].sort((a, b) => b.kept - a.kept);
  return { best: order[0], worst: order[order.length - 1] };
}
