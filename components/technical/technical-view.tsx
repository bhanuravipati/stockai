"use client";

import { useEffect, useMemo, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { ChevronDownIcon, MinusIcon, TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import type { TechnicalResponse } from "@/app/api/companies/[symbol]/technical/route";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { gainLossText } from "@/lib/colors";
import { formatINR, formatPercent } from "@/lib/format";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";
import type { Factor, SignalNow, Verdict } from "@/lib/technical/analyse";
import record from "@/lib/technical/record.json";
import { RULES, ruleOf, type Group, type Rule } from "@/lib/technical/rules";
import { cn } from "@/lib/utils";
import { PriceChart, type Span } from "./price-chart";

interface Result { times: number; ahead60: number; beat60: number; sure: boolean }
const RESULTS = record.signals as Record<string, Result>;

const VERDICTS: { id: Verdict; label: string }[] = [
  { id: "very-bearish", label: "Very bearish" }, { id: "bearish", label: "Bearish" }, { id: "neutral", label: "Neutral" }, { id: "bullish", label: "Bullish" }, { id: "very-bullish", label: "Very bullish" },
];
const GROUPS: Record<Group, string> = { trend: "Trend", strength: "Strength", breakout: "Breakouts", volume: "Volume", momentum: "Momentum", pattern: "Patterns", candle: "Candles" };
const ORDER = Object.keys(GROUPS) as Group[];

const day = (date: string) => new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const ago = (days: number | null) => (days === null ? "" : days === 0 ? "on the last day" : days === 1 ? "1 trading day ago" : `${days} trading days ago`);

/** What followed on Indian shares, in one sentence. "Sure" is decided where it is measured. */
function pastOf(id: string): { short: string; long: string; tone: number } | null {
  const r = RESULTS[id];
  if (!r) return null;
  const size = Math.abs(r.ahead60).toFixed(1);
  const way = r.ahead60 >= 0 ? "ahead of" : "behind";
  const beat = `They beat the average share ${r.beat60}% of the time; any share on any day does so ${RESULTS.any.beat60}% of the time.`;
  return r.sure
    ? { short: `${size}% ${r.ahead60 >= 0 ? "ahead" : "behind"}`, long: `Three months later, shares with this were ${size}% ${way} the average share. ${beat}`, tone: Math.sign(r.ahead60) }
    : { short: "No clear result", long: `What came after was too uneven to depend on. ${beat}`, tone: 0 };
}

export function TechnicalView({ symbol }: { symbol: string }) {
  const query = useSearchParams();
  const path = usePathname();
  const chart = useRef<HTMLDivElement>(null);
  const { data, error, isLoading, mutate } = useSWR<TechnicalResponse>(`/api/companies/${symbol}/technical`, fetcher, { revalidateOnFocus: false, shouldRetryOnError: false });

  const wanted = query.get("span");
  const span: Span = wanted === "week" || wanted === "month" ? wanted : "day";
  const open = query.get("sig");
  const write = (change: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(change)) if (value) next.set(key, value); else next.delete(key);
    window.history.replaceState(null, "", next.size ? `${path}?${next}` : path);
  };

  const picked = useMemo(() => {
    const [rule, now] = [open ? ruleOf(open) : undefined, data?.signals.find((s) => s.id === open)];
    return rule && now ? { rule, now } : null;
  }, [open, data]);
  const pick = (id: string) => {
    write(open === id ? { sig: null } : { sig: id, span: null });
    // On a phone the chart is above the list.
    if (open !== id && window.innerWidth < 1024) chart.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-36" /><div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]"><Skeleton className="h-[640px]" /><Skeleton className="h-[640px]" /></div></div>;
  if (error || !data) return <div className="rounded-xl border bg-card p-6 text-sm"><p>{extractErrorMessage(error, "The prices could not be read.")}</p><Button size="sm" variant="secondary" className="mt-3" onClick={() => void mutate()}>Try again</Button></div>;

  const trading = data.asOf !== null && data.bars[data.bars.length - 1].date > data.asOf;
  return (
    <div className="space-y-4">
      <Headline data={data} trading={trading} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div ref={chart} className="min-w-0 scroll-mt-32">
          <PriceChart symbol={symbol} bars={data.bars} span={span} onSpan={(s) => write({ span: s === "day" ? null : s })} support={data.support} resistance={data.resistance} picked={picked} />
        </div>
        {data.enough && <SignalList signals={data.signals} open={open} onPick={pick} />}
      </div>
      <p className="text-xs text-muted-foreground">
        This describes the price chart by fixed rules, with no AI. It is not advice, and it knows nothing about the business. Past results: {record.companies} Indian companies, {record.from} to {record.to}, before costs and tax, without companies that have since left the exchange. Chart by <a className="underline" href="https://klinecharts.com" target="_blank" rel="noreferrer">KLineChart</a>, which includes parts of <a className="underline" href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView</a> Lightweight Charts.
      </p>
    </div>
  );
}

function Headline({ data, trading }: { data: TechnicalResponse; trading: boolean }) {
  const at = VERDICTS.findIndex((v) => v.id === data.verdict);
  const past = data.verdict ? pastOf(`verdict:${data.verdict}`) : null;
  const tone = at < 0 || at === 2 ? "text-foreground" : at > 2 ? "text-gain" : "text-loss";
  return (
    <section className="grid gap-x-8 gap-y-4 rounded-xl border bg-card p-4 md:p-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" aria-label="Verdict">
      <div>
        <p className="text-xs text-muted-foreground">What the chart says, for weeks to months{data.asOf && ` · prices up to ${day(data.asOf)}`}</p>
        <h2 className={cn("mt-1 text-2xl font-semibold", tone)}>{at < 0 ? "Too new to judge" : VERDICTS[at].label}</h2>
        {at >= 0 && (
          <div className="mt-2 flex max-w-sm gap-1" aria-hidden>
            {VERDICTS.map((v, i) => <span key={v.id} className={cn("h-1.5 flex-1 rounded-full", i !== at ? "bg-muted" : i > 2 ? "bg-gain" : i < 2 ? "bg-loss" : "bg-foreground")} />)}
          </div>
        )}
        <p className="mt-3 text-sm">{data.summary}</p>
        {past && <p className="mt-2 text-xs text-muted-foreground"><span className="font-medium text-foreground">How this verdict did before:</span> {past.long}{data.verdict?.startsWith("very") && " “Very” means more things agree. It has not meant a bigger move."}</p>}
        {trading && <p className="mt-2 text-xs text-muted-foreground">Today is still trading. It is on the chart and is judged after the close.</p>}
      </div>
      {data.factors.length > 0 && <dl className="grid content-start gap-x-6 gap-y-3 sm:grid-cols-2">{data.factors.map((f) => <FactorRow key={f.id} factor={f} />)}</dl>}
    </section>
  );
}

function FactorRow({ factor }: { factor: Factor }) {
  const Icon = factor.points > 0 ? TrendingUpIcon : factor.points < 0 ? TrendingDownIcon : MinusIcon;
  const word = factor.points > 0 ? "Bullish" : factor.points < 0 ? "Bearish" : "Neutral";
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-sm font-medium"><Icon className={cn("size-4", gainLossText(factor.points))} aria-hidden />{factor.label}<span className={cn("text-xs font-normal", gainLossText(factor.points))}>{word}</span></dt>
      <dd className="mt-0.5 text-xs text-muted-foreground">{factor.sentence}</dd>
    </div>
  );
}

function SignalList({ signals, open, onPick }: { signals: SignalNow[]; open: string | null; onPick: (id: string) => void }) {
  const byId = new Map(signals.map((s) => [s.id, s]));
  const rows = [...RULES].sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group)).map((rule) => ({ rule, now: byId.get(rule.id)! })).filter((r) => r.now);
  const on = rows.filter((r) => r.now.on);
  const off = rows.filter((r) => !r.now.on);
  const count = (side: string) => on.filter((r) => r.rule.side === side).length;
  const list = useRef<HTMLElement>(null);
  // A link may open on a signal far down the list. Only the list moves, never the page.
  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>("[aria-expanded=true]");
    if (row && list.current) list.current.scrollTop += row.getBoundingClientRect().top - list.current.getBoundingClientRect().top - 72;
  }, []);
  return (
    <section ref={list} className="rounded-xl border bg-card lg:max-h-[640px] lg:overflow-y-auto" aria-label="Signals">
      <header className="sticky top-0 z-10 border-b bg-card px-4 py-3">
        <h2 className="flex justify-between gap-2 text-sm font-semibold">Signals now<span className="text-xs font-normal text-muted-foreground">3 months later, usually</span></h2>
        <p className="text-xs text-muted-foreground"><span className="text-gain">{count("up")} bullish</span>, <span className="text-loss">{count("down")} bearish</span>, of {rows.length} looked for. Click one to see it on the chart.</p>
      </header>
      {on.length ? <ul className="divide-y">{on.map((r) => <SignalRow key={r.rule.id} {...r} open={open === r.rule.id} onPick={onPick} />)}</ul> : <p className="p-4 text-sm text-muted-foreground">None of them is on now.</p>}
      <details className="group border-t" open={off.some((r) => r.rule.id === open) || undefined}>
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium">Not there now ({off.length})<ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" /></summary>
        {ORDER.map((group) => {
          const inside = off.filter((r) => r.rule.group === group);
          return inside.length > 0 && <div key={group}><h3 className="bg-muted/50 px-4 py-1.5 text-xs text-muted-foreground">{GROUPS[group]}</h3><ul className="divide-y">{inside.map((r) => <SignalRow key={r.rule.id} {...r} open={open === r.rule.id} onPick={onPick} />)}</ul></div>;
        })}
      </details>
    </section>
  );
}

function SignalRow({ rule, now, open, onPick }: { rule: Rule; now: SignalNow; open: boolean; onPick: (id: string) => void }) {
  const past = pastOf(rule.id);
  const up = rule.side === "up";
  const Icon = up ? TrendingUpIcon : TrendingDownIcon;
  const over = now.before.filter((b) => b.later !== null);
  const when = now.date === null ? "Not seen in these years" : now.on ? (rule.state ? `Since ${day(now.date)}` : `${day(now.date)}, ${ago(now.ago)}`) : `Last seen ${day(now.date)}`;
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => onPick(rule.id)} className={cn("flex w-full items-start gap-2.5 px-4 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none", open && "bg-muted/60")}>
        <Icon className={cn("mt-0.5 size-4 shrink-0", !now.on ? "text-muted-foreground" : up ? "text-gain" : "text-loss")} aria-label={up ? "Bullish" : "Bearish"} />
        <span className="min-w-0 flex-1">
          <span className={cn("block text-sm", now.on && "font-medium")}>{rule.name}</span>
          <span className="block text-xs text-muted-foreground">{when}</span>
        </span>
        {past && <span className={cn("mt-0.5 max-w-24 shrink-0 text-right text-xs", past.tone ? gainLossText(past.tone) : "text-muted-foreground")}>{past.short}</span>}
      </button>
      {open && (
        <div className="space-y-2.5 bg-muted/60 px-4 pt-1 pb-3.5 text-xs">
          <p>{rule.about}</p>
          <p><span className="font-medium">What would undo it:</span> {rule.undo}{now.undo !== null && ` (${formatINR(now.undo)} now)`}.</p>
          {past && <p><span className="font-medium">On Indian shares:</span> {past.long}{past.tone !== 0 && past.tone !== (up ? 1 : -1) && ` So it has meant the opposite of what ${up ? "bullish" : "bearish"} suggests.`} Seen {RESULTS[rule.id].times.toLocaleString("en-IN")} times.</p>}
          {now.before.length > 0 && (
            <div>
              <p className="font-medium">{now.on ? "Earlier on this share" : "On this share"}, and its move over the next three months</p>
              <ul className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 tabular-nums">
                {now.before.map((b) => <li key={b.date} className="flex justify-between gap-2"><span className="text-muted-foreground">{day(b.date)}</span>{b.later === null ? <span className="text-muted-foreground">not over</span> : <span className={gainLossText(b.later)}>{formatPercent(Math.round(b.later * 1000) / 10, { signed: true })}</span>}</li>)}
              </ul>
              {over.length > 0 && <p className="mt-1 text-muted-foreground">Too few to prove anything.</p>}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
