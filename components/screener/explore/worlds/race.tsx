"use client";

import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { PauseIcon, PlayIcon, RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { YearFigures } from "@/lib/company-history";
import { formatCr } from "@/lib/format";
import { MEASURES, stopsOf, type Measure } from "@/lib/screener/city";
import { grownText, marksOf, pageOf, ranked, runnersOf, trackEnd } from "@/lib/screener/worlds";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";
import { Pager, useNarrow } from "./parts";
import { Stage, type Label } from "./stage";
import type { WorldProps } from "./world";

const LONG = 100;
const LANE = 7.6;
const BEHIND = 22;
const LEG_MS = 2000;
const AHEAD = "#4b96e6";
const BACK = "#e0605f";

/** Everyone starts on one line; each year they run as far as they grew. */
export function Race({ companies, open, onOpen, motion, measure, set }: WorldProps & { measure: Measure; set: (next: Record<string, string | null>) => void }) {
  const size = useNarrow() ? 6 : 10;
  const { data: history, error } = useSWR<Record<string, YearFigures[]>>("/api/companies/screen/history", fetcher, { revalidateOnFocus: false });
  const stops = useMemo(() => (history ? stopsOf(companies, history) : []), [companies, history]);
  const able = useMemo(() => (history && stops.length > 1 ? runnersOf(companies, history, stops, measure) : []), [companies, history, stops, measure]);
  const [turned, setPage] = useState(0);
  const page = Math.min(turned, Math.max(0, Math.ceil(able.length / size) - 1));
  const runners = useMemo(() => { const by = new Map(able.map((r) => [r.company.symbol, r])); return pageOf(able.map((r) => r.company), page, size, open).map((c) => by.get(c.symbol)!); }, [able, page, size, open]);
  const [stop, setStop] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = stops.length - 1;
  const at = Math.max(0, Math.min(stop, last));
  const running = playing && at < last;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setStop(at + 1), at ? LEG_MS : 150);
    return () => clearTimeout(timer);
  }, [running, at]);

  const places = useMemo(() => (runners.length && stops.length ? ranked(runners, at) : []), [runners, at, stops]);
  const { picture, labels } = useMemo(() => {
    const end = trackEnd(runners);
    const far = (x: number) => Math.max(-BEHIND, Math.min(LONG + 3, x >= 1 ? ((x - 1) / (end - 1)) * LONG : (x - 1) * BEHIND));
    const deep = size * LANE;
    const zOf = (i: number) => (i - (runners.length - 1) / 2) * LANE;
    const props = [
      { x: (LONG - BEHIND) / 2, y: -1, z: 0, w: LONG + BEHIND + 12, h: 1, d: deep + 2, color: "#262e3d" },
      ...runners.map((_, i) => ({ x: (LONG - BEHIND) / 2, y: 0, z: zOf(i), w: LONG + BEHIND + 12, h: 0.05, d: LANE * 0.86, color: "#313b4e" })),
      ...marksOf(end).map((m) => ({ x: far(m), y: 0.02, z: 0, w: m === 1 ? 0.9 : 0.25, h: 0.12, d: deep + 2, color: m === 1 ? "#ffffff" : "#6c7890" })),
    ];
    const pieces = runners.map((r, i) => ({ key: r.company.symbol, id: r.company.symbol, x: far(r.at[at]), y: 0.05, z: zOf(i), w: 5.4, h: 6.2, color: r.at[at] < 0.995 ? BACK : AHEAD }));
    const labels: Label[] = [
      ...marksOf(end).map((m) => ({ key: `m${m}`, x: far(m), y: 0, z: deep / 2 + 1.4, side: "under" as const, tone: "soft" as const, text: m === 1 ? "Start" : grownText(m) })),
      ...runners.map((r) => ({ key: r.company.symbol, on: r.company.symbol, tone: r.company.symbol === open ? ("strong" as const) : ("plain" as const), text: <>{r.company.symbol}{at > 0 && ` ${grownText(r.at[at])}${far(r.at[at]) > LONG ? " »" : ""}`}</> })),
    ];
    return { picture: { pieces, props, view: { x: (LONG - BEHIND) / 2, y: 0, z: 0, w: LONG + BEHIND + 36, h: deep * 0.75 + 16, from: [0, 1, 1] as [number, number, number] }, ms: LEG_MS, even: true }, labels };
  }, [runners, at, size, open]);

  if (!history) return error ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{extractErrorMessage(error, "The past years are not available")}</p> : <Skeleton className="h-[62svh] min-h-80" />;
  const mine = places.findIndex((r) => r.company.symbol === open);
  const ended = at === last;
  const name = MEASURES[measure].toLowerCase();
  const say = (symbol: string) => {
    const r = runners.find((x) => x.company.symbol === symbol);
    return r && <><p className="font-medium">{r.company.name}</p><p>{MEASURES[measure]} {at ? `went from ${formatCr(r.amounts[0])} in ${stops[0].label} to ${formatCr(r.amounts[at])} ${stops[at].year === null ? "now" : `in ${stops[at].label}`}, ${grownText(r.at[at])}.` : `of ${formatCr(r.amounts[0])} at the start.`}</p></>;
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex rounded-lg border p-0.5" role="group" aria-label="What they race by">
          {(Object.keys(MEASURES) as Measure[]).map((k) => <button key={k} type="button" aria-pressed={measure === k} onClick={() => { set({ of: k === "sales" ? null : k }); setStop(0); setPage(0); setPlaying(false); }} className={cn("rounded-md px-2.5 py-1 text-xs", measure === k ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>{MEASURES[k]}</button>)}
        </div>
        <Pager page={page} size={size} total={able.length} onPage={(p) => { setPage(p); setStop(0); setPlaying(false); }} />
      </div>
      {!runners.length ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No past years are saved for these companies by {name}.</p> : (
        <><p className="rounded-lg bg-muted/50 px-4 py-2 font-medium" aria-live="polite">{at === 0 ? (mine < 0 ? "Click a company to follow it, then start the race" : `You are following ${open}`) : ended ? `${places[0].company.symbol} grew most${mine > 0 ? `; ${open} came ${mine + 1} of ${places.length}` : mine === 0 ? ", the one you followed" : ""}` : mine >= 0 ? `${open} is ${mine + 1} of ${places.length}` : `${places[0].company.symbol} leads`}</p>
        <Stage shape="person" picture={picture} labels={labels} open={open} motion={motion} about={say} onOpen={onOpen} title={`${runners.length} companies racing by ${name}`}>
          <p className="pointer-events-none absolute top-3 left-4 text-3xl font-semibold tabular-nums opacity-80">{stops[at].label}</p>
        </Stage></>
      )}
      {runners.length > 0 && (
        <div className="flex items-center gap-3">
          <Button size="sm" onClick={() => { if (running) return setPlaying(false); if (ended) setStop(0); setPlaying(true); }}>{running ? <PauseIcon /> : ended ? <RotateCcwIcon /> : <PlayIcon />}{running ? "Pause" : ended ? "Race again" : at ? "Go on" : "Start the race"}</Button>
          <div className="flex flex-1 flex-wrap gap-1" role="group" aria-label="Year">{stops.map((s, i) => <button key={s.label} type="button" aria-pressed={i === at} onClick={() => { setPlaying(false); setStop(i); }} className={cn("rounded-md px-2.5 py-1 text-xs tabular-nums", i === at ? "bg-muted font-semibold" : "text-muted-foreground hover:text-foreground")}>{s.label}</button>)}</div>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">
        Blue has grown since the start, red has shrunk. FY26 is April 2025 to March 2026; Now is the last 12 months.
        {able.length < companies.length && ` ${(companies.length - able.length).toLocaleString("en-IN")} without a figure above zero at the start${measure === "profit" ? ", such as those that made a loss," : ""} cannot be measured.`} Past growth does not say what comes next.
      </p>
    </div>
  );
}
