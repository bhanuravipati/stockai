/** How much a share swings against the Nifty, from weekly closes. Yahoo's own figure is not usable for Indian shares. */
import { mondayKey } from "./technicals";

export interface Close {
  /** YYYY-MM-DD */
  date: string;
  close: number;
}

const WEEKS = 104;
const MIN_WEEKS = 52;
const WEEK_MS = 7 * 86_400_000;

/** The slope of the share's weekly moves on the index's, over two years. Null with fewer than 52 weeks. */
export function betaAgainst(stock: Close[], index: Close[]): number | null {
  const indexOn = new Map(index.map((p) => [p.date, p.close]));
  // The last day of each week on which both traded.
  const weeks = new Map<string, { stock: number; index: number }>();
  for (const { date, close } of stock) {
    const level = indexOn.get(date);
    if (level !== undefined && level > 0 && close > 0) weeks.set(mondayKey(date), { stock: close, index: level });
  }

  const ends = [...weeks].sort(([a], [b]) => a.localeCompare(b));
  const moves = ends.slice(1).flatMap(([week, now], i) => {
    const [before, then] = ends[i];
    if (Date.parse(week) - Date.parse(before) !== WEEK_MS) return []; // a week is missing in between
    return [{ stock: now.stock / then.stock - 1, index: now.index / then.index - 1 }];
  }).slice(-WEEKS);
  if (moves.length < MIN_WEEKS) return null;

  const mean = (key: "stock" | "index") => moves.reduce((sum, m) => sum + m[key], 0) / moves.length;
  const [stockMean, indexMean] = [mean("stock"), mean("index")];
  const spread = moves.reduce((sum, m) => sum + (m.index - indexMean) ** 2, 0);
  if (spread < 1e-12) return null;
  return moves.reduce((sum, m) => sum + (m.stock - stockMean) * (m.index - indexMean), 0) / spread;
}
