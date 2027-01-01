/** The one picture that tells the most about an industry's trade. Pure: `components/screener/explore/own-picture.tsx` draws it. */
import type { YearFigures } from "@/lib/company-history";
import type { Explored } from "./explore";

export const OWN = {
  loop: {
    label: "Cash loop", keys: ["inventoryDays", "debtorDays", "payableDays"],
    about: "Days of money waiting in stock and with customers, to the right, less the days suppliers wait to be paid, to the left. The line is what the company must fund itself: shorter is better.",
  },
  cycle: {
    label: "Good and bad years", keys: ["revenue", "netIncome"],
    about: "What was kept of each ₹100 of sales in every year we have, from the worst to the best. The large dot is the last 12 months. A short bar means a steady business.",
  },
  people: {
    label: "Per employee", keys: ["revenue", "netIncome", "employees"],
    about: "Yearly sales for each employee in ₹ lakh, and the part kept as profit. Contract staff are often not counted, so compare companies of the same kind.",
  },
  interest: {
    label: "Eaten by interest", keys: ["interestCover"],
    about: "Of each ₹100 of operating profit, how much goes to lenders before the owners see any. At 100 nothing is left.",
  },
  stretch: {
    label: "Where returns come from", keys: ["assetsToEquity", "roa", "roe"],
    about: "Return on equity is what the assets earn (up) times how far own money is stretched (across). Everyone on one curve has the same return; those higher and further left get it with less risk.",
  },
} as const;
export type Own = keyof typeof OWN;

const good = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** One company's bar. `rank` puts the best first when it is lowest. */
export interface OwnRow { company: Explored; rank: number; text: string; marks: number[] }

/** `marks` by picture. loop: stock, customers, suppliers, own days. people: sales, profit. interest: the part eaten. cycle: lowest, highest, now, then each year. */
export function rowOf(own: Exclude<Own, "stretch">, c: Explored, history: Record<string, YearFigures[]>): OwnRow | null {
  switch (own) {
    case "loop": {
      const { inventoryDays: stock, debtorDays: customers, payableDays: suppliers } = c;
      if (!good(stock) || !good(customers) || !good(suppliers)) return null;
      const days = stock + customers - suppliers;
      return { company: c, rank: days, text: `${Math.round(days).toLocaleString("en-IN")} days`, marks: [stock, customers, suppliers, days] };
    }
    case "people": {
      if (!good(c.revenue) || !good(c.employees) || c.employees <= 0 || c.revenue <= 0) return null;
      const lakh = c.employees * 1e5;
      const profit = good(c.netIncome) ? c.netIncome / lakh : 0;
      return { company: c, rank: -profit, text: `${rupees(c.revenue / lakh)} L, keeps ${rupees(profit)}`, marks: [c.revenue / lakh, profit] };
    }
    case "interest": {
      if (!good(c.interestCover)) return null;
      // No operating profit to pay from counts as all of it.
      const eaten = c.interestCover <= 1 ? 100 : 100 / c.interestCover;
      return { company: c, rank: eaten, text: c.interestCover <= 1 ? "All of it" : `₹${Math.round(eaten)}`, marks: [eaten] };
    }
    case "cycle": {
      const kept = (sales: number | null, profit: number | null) => (good(sales) && good(profit) && sales > 0 ? (profit / sales) * 100 : null);
      const years = (history[c.symbol] ?? []).flatMap((y) => kept(y[1], y[2]) ?? []);
      const now = kept(c.revenue ?? null, c.netIncome ?? null);
      // Two years do not make a cycle.
      if (now === null || years.length < 3) return null;
      const all = [...years, now];
      return { company: c, rank: -Math.min(...all), text: `${rupees(Math.min(...all))} to ${rupees(Math.max(...all))}`, marks: [Math.min(...all), Math.max(...all), now, ...years] };
    }
  }
}
/** `₹12`, `₹4.5`, `-₹2.0`. */
export const rupees = (v: number) => `${v < 0 ? "-" : ""}₹${Math.abs(v) >= 10 ? Math.round(Math.abs(v)).toLocaleString("en-IN") : Math.abs(v).toFixed(1)}`;

export const ROWS = 16;
/** The largest companies shown, best first, and the middle of all that have the figures. */
export function rowsOf(own: Exclude<Own, "stretch">, companies: Explored[], history: Record<string, YearFigures[]>): { rows: OwnRow[]; middle: number | null; known: number } {
  const all = companies.flatMap((c) => rowOf(own, c, history) ?? []);
  const ranks = all.map((r) => r.rank).sort((a, b) => a - b);
  const largest = [...all].sort((a, b) => (b.company.marketCap ?? 0) - (a.company.marketCap ?? 0)).slice(0, ROWS);
  return { rows: largest.sort((a, b) => a.rank - b.rank), middle: ranks.length ? ranks[ranks.length >> 1] : null, known: all.length };
}
/** One odd company would stretch the scale until nobody else could be told apart, so the ends are cut here. The drawing marks a bar that goes on. */
export function span(own: Exclude<Own, "stretch">, rows: OwnRow[]): [number, number] {
  if (own === "interest") return [0, 100];
  const lows = rows.map((r) => (own === "loop" ? -r.marks[2] : own === "people" ? Math.min(0, r.marks[1]) : r.marks[0]));
  const highs = rows.map((r) => (own === "loop" ? r.marks[0] + r.marks[1] : own === "people" ? r.marks[0] : r.marks[1]));
  const cut = (values: number[], turn: number) => { const v = values.map((x) => x * turn).sort((a, b) => a - b); return turn * Math.min(v[v.length - 1] ?? 0, 2.5 * Math.max(1, v[Math.floor(v.length * 0.75)] ?? 1)); };
  return [Math.min(0, cut(lows, -1)) || 0, Math.max(1, cut(highs, 1))];
}
