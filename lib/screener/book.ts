/** Book value for each share, year by year. Pure: `components/screener/explore/book-years.tsx` draws it. */
import type { YearFigures } from "@/lib/company-history";
import type { Explored } from "./explore";

export const BOOK_KEYS = ["bookValueGrowth3y"];

export interface BookYear { year: number; book: number }
export interface BookRow { company: Explored; years: BookYear[]; growth: number | null }

export const booksOf = (history: YearFigures[] | undefined): BookYear[] =>
  (history ?? []).flatMap(([year, , , , , , book]) => (typeof book === "number" ? [{ year, book }] : []));

const ROWS = 16;
/** A year only a few of the shown have ended would be a nearly empty column. */
const MOST_HAVE = 0.25;
/** The largest companies, the fastest growing first; the years at least a quarter of them have; and the middle growth of all. */
export function bookRows(companies: Explored[], history: Record<string, YearFigures[]>): { rows: BookRow[]; years: number[]; middle: number | null; measured: number; known: number } {
  const all = companies.flatMap((company): BookRow[] => {
    const years = booksOf(history[company.symbol]);
    return years.length < 2 ? [] : [{ company, years, growth: company.bookValueGrowth3y ?? null }];
  });
  const rows = [...all].sort((a, b) => (b.company.marketCap ?? 0) - (a.company.marketCap ?? 0)).slice(0, ROWS).sort((a, b) => (b.growth ?? -Infinity) - (a.growth ?? -Infinity) || 0);
  const count = new Map<number, number>();
  for (const { years } of rows) for (const { year } of years) count.set(year, (count.get(year) ?? 0) + 1);
  const growths = all.flatMap((r) => r.growth ?? []).sort((a, b) => a - b);
  return { rows, years: [...count].filter(([, n]) => n >= rows.length * MOST_HAVE).map(([y]) => y).sort((a, b) => a - b), middle: growths.length ? growths[growths.length >> 1] : null, measured: growths.length, known: all.length };
}
export const yearName = (year: number) => `FY${String(year).padStart(2, "0")}`;
