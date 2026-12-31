"use client";

import { useMemo } from "react";
import useSWR from "swr";
import type { YearFigures } from "@/lib/company-history";
import { formatChartValue, formatPeerValue, getPeerColumn, toChartValue } from "@/lib/peer-columns";
import { bookRows, booksOf, yearName, type BookYear } from "@/lib/screener/book";
import type { Explored } from "@/lib/screener/explore";
import { rupees } from "@/lib/screener/pictures";
import { fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";
import type { ChartProps } from "./shared";

const GROWTH = getPeerColumn("bookValueGrowth3y")!;
const TALL = 26;

/** One bar for each year, as tall as its part of the company's own best year: ₹20 and ₹2,000 a share cannot stand on one scale. */
function Bars({ books, years }: { books: BookYear[]; years: number[] }) {
  const most = Math.max(...books.map((b) => Math.abs(b.book)), Number.MIN_VALUE);
  const last = books.at(-1)?.year;
  return (
    <span className="grid gap-x-1" style={{ gridTemplateColumns: `repeat(${years.length}, minmax(0, 1fr))` }}>
      {years.map((year) => {
        const book = books.find((b) => b.year === year)?.book;
        return (
          <span key={year} className="flex flex-col items-center justify-end gap-0.5">
            {book !== undefined && <span aria-hidden className={cn("w-full max-w-12 rounded-t-[3px]", book < 0 ? "bg-loss" : year === last ? "bg-chart-1" : "bg-chart-1/40")} style={{ height: Math.max(2, (Math.abs(book) / most) * TALL) }} />}
            <span className="text-[11px] leading-none text-muted-foreground tabular-nums"><span className="sr-only">{yearName(year)} </span>{book === undefined ? "–" : rupees(book)}</span>
          </span>
        );
      })}
    </span>
  );
}
const YearNames = ({ years }: { years: number[] }) => (
  <span aria-hidden className="grid gap-x-1 text-center text-[11px] text-muted-foreground" style={{ gridTemplateColumns: `repeat(${years.length}, minmax(0, 1fr))` }}>{years.map((y) => <span key={y}>{yearName(y)}</span>)}</span>
);

/** Every company's book value per share at each year end, the fastest growing first. */
export function BookYears({ companies, chosen, open, onOpen }: ChartProps) {
  const { data, error } = useSWR<Record<string, YearFigures[]>>("/api/companies/screen/history", fetcher, { revalidateOnFocus: false });
  const inside = useMemo(() => (chosen ? companies.filter((c) => chosen.has(c.symbol)) : companies), [companies, chosen]);
  const { rows, years, middle, measured, known } = useMemo(() => bookRows(inside, data ?? {}), [inside, data]);
  if (error && !data) return <p className="text-xs text-muted-foreground">The past years are not available now.</p>;
  if (!data) return <p className="text-xs text-muted-foreground">Reading the past years…</p>;
  if (!rows.length) return <p className="text-xs text-muted-foreground">No company here has these figures.</p>;
  const line = "grid w-full grid-cols-[minmax(0,1fr)_auto] items-end gap-x-3 gap-y-1.5 px-1 @md:grid-cols-[minmax(0,3fr)_minmax(0,5fr)_5rem]";
  return (
    <div className="@container flex h-full min-h-0 flex-col gap-2">
      <p className="text-xs text-muted-foreground">Book value is what would be left for each share if the company sold all it owns and paid all it owes. Bars that climb mean each share is backed by more every year.</p>
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <div className={cn(line, "sticky top-0 z-10 bg-card pb-1 text-[11px] text-muted-foreground")}>
          <span>₹ a share</span>
          <span className="order-last col-span-2 @md:order-none @md:col-span-1"><YearNames years={years} /></span>
          <span className="text-right">A year</span>
        </div>
        <ul className="space-y-1">
          {rows.map(({ company, years: books, growth }) => (
            <li key={company.symbol}>
              <button type="button" aria-pressed={open === company.symbol} onClick={() => onOpen(company.symbol)} className={cn(line, "rounded py-1 text-left text-xs hover:bg-muted", open === company.symbol && "bg-muted")}>
                <span className="truncate">{company.name}</span>
                <span className="order-last col-span-2 @md:order-none @md:col-span-1"><Bars books={books} years={years} /></span>
                <span className="text-right tabular-nums">{formatPeerValue(GROWTH, growth ?? undefined)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-[11px] text-muted-foreground">
        {known > rows.length ? `The ${rows.length} largest, fastest growing first. ` : "Fastest growing first. "}{middle !== null && `The middle company of ${measured.toLocaleString("en-IN")}: ${formatChartValue(GROWTH, toChartValue(GROWTH, middle)!)} a year. `}Bars compare a company with itself. Bonuses and splits are evened out.
      </p>
    </div>
  );
}

/** The same for the companies in the side panel. */
export function PanelBooks({ people }: { people: Explored[] }) {
  const of = people.map((p) => p.symbol).sort().join(",");
  const { data } = useSWR<Record<string, YearFigures[]>>(`/api/companies/screen/history?of=${encodeURIComponent(of)}`, fetcher, { revalidateOnFocus: false, keepPreviousData: true });
  const found = people.flatMap((company) => { const books = booksOf(data?.[company.symbol]); return books.length < 2 ? [] : [{ company, books }]; });
  if (!found.length) return null;
  const years = [...new Set(found.flatMap((f) => f.books.map((b) => b.year)))].sort((a, b) => a - b);
  return (
    <section aria-label="Book value per share" className="space-y-2 border-t border-border/60 pt-3">
      <h4 className="text-xs font-medium">Book value per share</h4>
      {found.map(({ company, books }) => (
        <div key={company.symbol} className="space-y-1">
          {people.length > 1 && <p className="truncate text-[11px] text-muted-foreground">{company.name}</p>}
          <Bars books={books} years={years} />
        </div>
      ))}
      <YearNames years={years} />
    </section>
  );
}
