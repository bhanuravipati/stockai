/** The charts of "My board": which, how large, and in what order. Kept in the page's address and in the browser. Pure but for `loadBoard` and `saveBoard`. */
import { getPeerColumn } from "@/lib/peer-columns";
import { BOOK_KEYS } from "./book";
import { OWN, type Own } from "./pictures";

export const CHARTS = {
  map: { label: "Market map", about: "Two metrics against each other, one bubble per company", metrics: ["Across", "Up"] },
  spread: { label: "Spread", about: "How many companies stand where on one metric", metrics: ["Metric"] },
  top: { label: "Top companies", about: "The ten best on one metric", metrics: ["Metric"] },
  industries: { label: "Industries", about: "The middle company of each industry on one metric", metrics: ["Metric"] },
  heat: { label: "Heatmap", about: "Tiles sized by market cap and coloured by one metric", metrics: ["Colour"] },
  book: { label: "Book value by year", about: "What each share is backed by, at every year end we have", metrics: [] },
  own: { label: "Industry picture", about: "Made for one kind of business: cash loop, good and bad years, interest and more", metrics: [] },
  lines: { label: "Many metrics", about: "One line per company across six metrics", metrics: [] },
} as const;
export type ChartKind = keyof typeof CHARTS;
export interface BoardChart { id: string; kind: ChartKind; keys: string[]; wide: number; tall: number }

/** Twelfths of the width, and rows. */
export const WIDTHS = [4, 6, 8, 12];
export const HEIGHTS = [1, 2, 3];
const MOST = 12;

export const STARTER = "map:8x2:peRatio:roce,industries:4x2:roce,spread:4x1:peRatio,spread:4x1:return1y,spread:4x1:debtToEquity,heat:8x2:return1y,top:4x2:profitGrowth3y,book:12x2";

export const writeBoard = (charts: BoardChart[]) => charts.map((c) => [c.kind, `${c.wide}x${c.tall}`, ...c.keys].join(":")).join(",");

/** What cannot be read is left out, so an old link still opens. */
export function readBoard(text: string | null): BoardChart[] | null {
  if (text === null) return null;
  return text.split(",").slice(0, MOST).flatMap((part, i): BoardChart[] => {
    const [kind, size = "", ...keys] = part.split(":");
    if (!Object.hasOwn(CHARTS, kind)) return [];
    const [wide, tall] = size.split("x").map(Number);
    // Its one key is a picture, not a metric.
    const own = kind === "own";
    const needed = own ? 1 : CHARTS[kind as ChartKind].metrics.length;
    if (!WIDTHS.includes(wide) || !HEIGHTS.includes(tall) || keys.length !== needed || !keys.every((k) => (own ? Object.hasOwn(OWN, k) : getPeerColumn(k)))) return [];
    return [{ id: `${i}-${part}`, kind: kind as ChartKind, keys, wide, tall }];
  });
}
/** Every metric a chart draws. */
export const metricsOf = ({ kind, keys }: BoardChart): readonly string[] => (kind === "own" ? OWN[keys[0] as Own].keys : kind === "book" ? BOOK_KEYS : keys);
export const boardIsFull = (charts: BoardChart[]) => charts.length >= MOST;

const KEY = "nebulion:screen-board";
/** Each industry family keeps a board of its own. */
const keyOf = (family?: string) => (family ? `${KEY}:${family}` : KEY);
export function loadBoard(family?: string): string | null {
  if (typeof window === "undefined") return null;
  try { return window.localStorage.getItem(keyOf(family)); } catch { return null; }
}
export function saveBoard(text: string, family?: string): void {
  try { window.localStorage.setItem(keyOf(family), text); } catch { /* full or blocked: the link still has it */ }
}
