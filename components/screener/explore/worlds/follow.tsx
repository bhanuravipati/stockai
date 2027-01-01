"use client";

import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { ArrowRightIcon, PauseIcon, PlayIcon, RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { amountAt, coinsOf, fits, flowIn, isOdd, rupees, said, swing, tradesIn, usualOf, type Flows } from "@/lib/industry/follow";
import { playbookOf, stopsFor, wordFor, type Stop } from "@/lib/industry/playbooks";
import type { Explored } from "@/lib/screener/explore";
import { pageOf } from "@/lib/screener/worlds";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";
import { Pager, useNarrow } from "./parts";
import { Stage, type Label } from "./stage";
import type { WorldProps } from "./world";

const COIN = 3.1;
const THICK = { wide: 0.74, narrow: 2 };
const HIGH = 10;
const PITCH = 20;
/** Between companies, and how thick a coin is: on a phone there is height to spare and no width. */
const LANE = { wide: 14.5, narrow: 42 };
const STEP_MS = 2600;
const GOLD = "#e9bd4b";
const GREY = "#8b95a8";
const LOOK = "#4b96e6";
const RED = "#e0605f";
const TOWERS_DEEP = 2;

/** Where the nth coin of a heap lies: stacks of ten, two deep. */
const spot = (n: number, towers: number, thick: number) => {
  const tower = Math.floor(n / HIGH);
  const wide = Math.ceil(towers / TOWERS_DEEP);
  return { x: (Math.floor(tower / TOWERS_DEEP) - (wide - 1) / 2) * (COIN + 0.25), y: (n % HIGH) * thick, z: ((tower % TOWERS_DEEP) - 0.5) * (COIN + 0.25) };
};

/** ₹100 comes in on the left. Stop by stop everyone takes their share, and what is left at the end is the profit. */
export function Follow({ companies, everyone, open, onOpen, motion, trade, set }: WorldProps & { everyone: Explored[]; trade: string | null; set: (next: Record<string, string | null>) => void }) {
  const narrow = useNarrow();
  const size = narrow ? 2 : 4;
  const { data: flows, error } = useSWR<Flows>("/api/companies/screen/flows", fetcher, { revalidateOnFocus: false });
  const trades = useMemo(() => (flows ? tradesIn(companies, flows) : []), [companies, flows]);
  const opened = playbookOf(companies.find((c) => c.symbol === open)?.industry);
  const book = (trades.find((t) => t.book.key === trade) ?? trades.find((t) => t.book === opened) ?? trades.find((t) => t.book.key === "banks") ?? trades[0])?.book;
  const [wantedYear, setYear] = useState<number | null>(null);
  const [turned, setPage] = useState(0);
  const [asked, setAsked] = useState(0);
  const [playing, setPlaying] = useState(true);
  const stops = useMemo(() => (book ? stopsFor(book) : []), [book]);

  const { able, silent, years, usual, year } = useMemo(() => {
    if (!book || !flows) return { able: [], silent: 0, years: [], usual: {}, year: null };
    const kind = companies.filter((c) => playbookOf(c.industry)?.key === book.key);
    const last = (c: Explored) => flows[c.symbol]?.filter((f) => fits(f, book)) ?? [];
    const counts = new Map<number, number>();
    for (const c of kind) for (const f of last(c)) counts.set(f.year, (counts.get(f.year) ?? 0) + 1);
    const most = Math.max(0, ...counts.values());
    const years = [...counts].filter(([, n]) => n >= most / 2).map(([y]) => y).sort((a, b) => a - b).slice(-4);
    const year = wantedYear !== null && years.includes(wantedYear) ? wantedYear : null;
    const able = kind.filter((c) => flowIn(last(c), year)).sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0));
    // The usual one is of everybody in the trade, not only of those the screen kept.
    const peers = everyone.filter((c) => playbookOf(c.industry)?.key === book.key).flatMap((c) => flowIn(last(c), year) ?? []);
    return { able, silent: kind.length - able.length, years, usual: usualOf(peers, book), year };
  }, [book, flows, companies, everyone, wantedYear]);

  const page = Math.min(turned, Math.max(0, Math.ceil(able.length / size) - 1));
  const shown = useMemo(() => (book && flows ? pageOf(able, page, size, open).flatMap((company) => {
    const mine = flows[company.symbol].filter((f) => fits(f, book));
    const flow = flowIn(mine, year);
    return flow ? [{ company, flow, mine, coins: coinsOf(flow, book) }] : [];
  }) : []), [able, page, size, open, book, flows, year]);

  const at = Math.min(asked, stops.length);
  const running = playing && at < stops.length && shown.length > 0;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setAsked(at + 1), at ? STEP_MS : 1800);
    return () => clearTimeout(timer);
  }, [running, at]);

  const { picture, labels } = useMemo(() => {
    const [gap, thick] = narrow ? [LANE.narrow, THICK.narrow] : [LANE.wide, THICK.wide];
    const places = stops.length + 1;
    const xOf = (place: number) => (place - (places - 1) / 2) * PITCH;
    const zOf = (lane: number) => (lane - (shown.length - 1) / 2) * gap;
    const wide = places * PITCH;
    const deep = Math.max(1, shown.length) * gap;
    const now = at ? stops[at - 1] : null;
    const props = [
      { x: 0, y: -1, z: 0, w: wide + 4, h: 1, d: deep + 2, color: "#232b3a" },
      ...shown.flatMap((s, lane) => ["start", ...stops].map((stop, place) => ({ x: xOf(place), y: 0, z: zOf(lane), w: PITCH - 2.4, h: 0.12, d: gap - 1.6, color: stop === now ? "#4a5872" : stop === "kept" ? "#3d3a2c" : "#303a4d" }))),
    ];
    const pieces = shown.flatMap(({ company, coins }, lane) => {
      const total = Object.values(coins).reduce((t, n) => t + n, 0);
      let taken = 0;
      return stops.flatMap((stop, i) => {
        const count = coins[stop];
        const first = taken;
        taken += count;
        return Array.from({ length: count }, (_, n) => {
          const id = first + n;
          const gone = at > i;
          // After a loss it pays out more coins than came in: those are red and only appear where they are spent.
          const borrowed = id >= 100;
          if (borrowed && !gone) return null;
          // Coins leave from the top of the first heap.
          const from = spot(Math.max(0, Math.min(total, 100) - 1 - id), 10, thick);
          const to = spot(n, Math.ceil(count / HIGH), thick);
          const lies = gone ? { ...to, x: to.x + xOf(i + 1) } : { ...from, x: from.x + xOf(0) };
          return { key: `${company.symbol}:${id}`, id: company.symbol, x: lies.x, y: 0.12 + lies.y, z: zOf(lane) + lies.z, w: COIN, h: thick, color: borrowed ? RED : !gone || stop === "kept" ? GOLD : stop === book?.look ? LOOK : GREY, wait: (i === at - 1 ? n * 12 : 0) + lane * 60 };
        }).filter((p) => p !== null);
      });
    });
    const heap = (count: number) => 0.4 + Math.min(HIGH, count) * thick;
    const labels: Label[] = [
      ...["start", ...stops].map((stop, place) => ({ key: `s${stop}`, x: xOf(place), y: -1, z: deep / 2 + 1.6, side: "under" as const, tone: stop === now ? ("strong" as const) : ("soft" as const), text: <span className={cn("block whitespace-normal", narrow ? "w-12 text-[9px]" : "w-28")}>{stop === "start" ? "₹100 comes in" : book && wordFor(book, stop as Stop)}</span> })),
      ...shown.flatMap(({ company, flow, coins }, lane) => {
        const left = Math.max(0, 100 - stops.slice(0, at).reduce((t, s) => t + coins[s], 0));
        return [
          { key: `c${company.symbol}`, x: xOf(0), y: heap(left), z: zOf(lane), tone: company.symbol === open ? ("strong" as const) : ("plain" as const), text: narrow ? company.symbol : <>{company.symbol}{left > 0 && at < stops.length && ` ₹${left}`}</> },
          ...stops.slice(0, at).map((stop, i) => {
            const v = amountAt(flow, stop);
            return { key: `${company.symbol}${stop}`, x: xOf(i + 1), y: heap(coins[stop]), z: zOf(lane), tone: stop === now ? ("strong" as const) : ("plain" as const), text: v === null ? "Not told" : v < 0 ? `Lost ${rupees(v)}` : `${rupees(v)}${stop === "kept" && isOdd(flow) ? "*" : ""}` };
          }),
        ];
      }),
    ];
    return { picture: { pieces, props, view: { x: 0, y: 0, z: 1.5, w: wide + 14, h: deep * 0.72 + (narrow ? 34 : 18), from: [0, 0.78, 1] as [number, number, number] }, ms: 900, hop: 7 }, labels };
  }, [shown, stops, at, book, open, narrow]);

  if (!flows) return error ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{extractErrorMessage(error, "Where the money went is not available")}</p> : <Skeleton className="h-[62svh] min-h-80" />;
  if (!book) return <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Where the money went is not known for these companies.</p>;
  const again = () => { setAsked(0); setPlaying(true); };
  const say = (symbol: string) => { const s = shown.find((x) => x.company.symbol === symbol); return s && <><p className="font-medium">{s.company.name}</p><p>{said(s.flow, usual, book, s.company.symbol)}</p></>; };
  const largest = (key: string) => companies.filter((c) => playbookOf(c.industry)?.key === key).sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0))[0]?.symbol ?? null;
  const ended = at >= stops.length;
  const now = at ? stops[at - 1] : null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-2 text-xs text-muted-foreground">Industry
          <select value={book.key} onChange={(e) => { set({ trade: e.target.value, co: largest(e.target.value) }); setPage(0); again(); }} className="rounded-md border bg-background px-2 py-1 text-sm text-foreground">
            {trades.map((t) => <option key={t.book.key} value={t.book.key}>{t.book.label} ({t.count})</option>)}
          </select>
        </label>
        {years.length > 1 && (
          <div className="flex rounded-lg border p-0.5" role="group" aria-label="Year">
            {years.map((y, i) => { const on = year === y || (year === null && i === years.length - 1); return <button key={y} type="button" aria-pressed={on} onClick={() => { setYear(i === years.length - 1 ? null : y); setAsked(stops.length); setPlaying(false); }} className={cn("rounded-md px-2 py-1 text-xs tabular-nums", on ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>FY{y}</button>; })}
          </div>
        )}
        <Pager page={page} size={size} total={able.length} onPage={(p) => { setPage(p); again(); }} />
      </div>
      <div className="min-h-16 rounded-lg bg-muted/50 px-4 py-2" aria-live="polite">
        <p className="font-semibold">{!now ? `₹100 comes in: ${book.from.replace(/^[A-Z](?=[a-z])/, (l) => l.toLowerCase())}` : now === "kept" ? "What is left is the profit" : `${wordFor(book, now)}${usual[now] === undefined ? "" : `: usually ${rupees(usual[now]!)}`}`}</p>
        <p className="text-xs text-muted-foreground">{now === book.look || !now ? book.why : now === "kept" ? `The usual ${book.one} here keeps ${usual.kept === undefined ? "an unknown share" : usual.kept < 0 ? "nothing and makes a loss" : rupees(usual.kept)}.` : "Watch who pays more here, and what it leaves them at the end."}</p>
      </div>
      <Stage shape="coin" picture={picture} labels={labels} open={open} motion={motion} about={say} onOpen={onOpen} title={`Where ₹100 goes in ${shown.map((s) => s.company.name).join(", ")}`} />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => (ended ? again() : setPlaying(!running))}>{running ? <PauseIcon /> : ended ? <RotateCcwIcon /> : <PlayIcon />}{running ? "Pause" : ended ? "Play again" : "Go on"}</Button>
        <Button size="sm" variant="outline" disabled={ended} onClick={() => { setPlaying(false); setAsked(at + 1); }}>Next stop<ArrowRightIcon /></Button>
        <Button size="sm" variant="ghost" disabled={ended} onClick={() => { setPlaying(false); setAsked(stops.length); }}>Show the end</Button>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">Where every ₹100 goes, in rupees</caption>
          <thead><tr className="border-b text-xs text-muted-foreground"><th className="px-3 py-2 text-left font-normal">Of every ₹100</th>{stops.map((s) => <th key={s} className={cn("px-3 py-2 text-right font-normal", s === book.look && "font-medium text-foreground")}>{wordFor(book, s)}</th>)}</tr></thead>
          <tbody>
            {shown.map(({ company, flow }) => (
              <tr key={company.symbol} className={cn("border-b", company.symbol === open && "bg-chart-1/10")}>
                <th className="px-3 py-1.5 text-left font-medium"><button type="button" className="text-left hover:underline" onClick={() => onOpen(company.symbol)}>{company.name}</button></th>
                {stops.map((s) => { const v = amountAt(flow, s); return <td key={s} className={cn("px-3 py-1.5 text-right", s === "kept" && "font-semibold")}>{v === null ? <span className="text-xs text-muted-foreground">not told</span> : v < 0 ? `−${rupees(v)}` : `${rupees(v)}${s === "kept" && isOdd(flow) ? "*" : ""}`}</td>; })}
              </tr>
            ))}
            <tr className="text-muted-foreground"><th className="px-3 py-1.5 text-left font-normal">Usual {book.one}</th>{stops.map((s) => <td key={s} className="px-3 py-1.5 text-right">{usual[s] === undefined ? "not known" : usual[s]! < 0 ? `−${rupees(usual[s]!)}` : rupees(usual[s]!)}</td>)}</tr>
          </tbody>
        </table>
      </div>
      <ul className="grid gap-2 text-sm md:grid-cols-2">
        {shown.map((s) => {
          const range = swing(s.mine);
          return <li key={s.company.symbol} className="rounded-lg border px-3 py-2"><p>{said(s.flow, usual, book, s.company.name)}</p>{range && <p className="mt-1 text-xs text-muted-foreground">In its best year (FY{range.best.year}) it {range.best.kept < 0 ? `lost ${rupees(range.best.kept)}` : `kept ${rupees(range.best.kept)}`}, in its worst (FY{range.worst.year}) it {range.worst.kept < 0 ? `lost ${rupees(range.worst.kept)}` : `kept ${rupees(range.worst.kept)}`}.</p>}</li>;
        })}
      </ul>
      <p className="text-sm"><strong>How such companies are priced.</strong> <span className="text-muted-foreground">{book.value}</span></p>
      <p className="text-[11px] text-muted-foreground">
        One coin is ₹1 of every ₹100 that came in, by the last yearly accounts (FY26 is April 2025 to March 2026). Blue marks the stop that tells most in this trade; red coins were spent beyond what came in. The usual {book.one} is the middle one of its kind at each stop, so its row need not add up to 100.
        {shown.some((s) => isOdd(s.flow)) && " * Much of its ₹100 came from outside its trade, so it may not keep as much again."}
        {book.bank && " Bad loans here means money set aside for them in the year, not the share of loans gone bad (NPA)."}
        {silent > 0 && ` ${silent} left out: their accounts do not show these parts.`} Keeping more is not advice to buy.
      </p>
    </div>
  );
}
