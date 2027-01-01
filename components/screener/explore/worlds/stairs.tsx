"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckIcon, HelpCircleIcon, PauseIcon, PlayIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { checksFor, climb, MOST_CLIMBERS, result } from "@/lib/screener/worlds";
import { cn } from "@/lib/utils";
import { useNarrow } from "./parts";
import { Stage, type Label } from "./stage";
import type { WorldProps } from "./world";

const WIDE = 100;
const RISE = 4.2;
const DEEP = 13;
const FLOOR = 25;
const CHECK_MS = 2900;
const NAMED = 12;
/** From the ground to the top step: one hue, lighter is higher. */
const TONES = ["#5b6270", "#3f6799", "#3a7cc4", "#4b96e6", "#7db6f3", "#b9d8fb"];
const tone = (step: number, last: number) => TONES[last ? Math.round((step / last) * (TONES.length - 1)) : 0];

/** Everyone starts on the ground and climbs a step for every check passed. */
export function Stairs({ companies, open, onOpen, motion }: WorldProps) {
  const narrow = useNarrow();
  const [off, setOff] = useState<string[]>([]);
  const all = useMemo(() => checksFor(companies), [companies]);
  const checks = useMemo(() => all.filter((c) => !off.includes(c.id)), [all, off]);
  const climbers = useMemo(() => climb(companies, checks), [companies, checks]);
  /** How many checks have been asked so far. */
  const [asked, setAsked] = useState(0);
  const [playing, setPlaying] = useState(true);
  const at = Math.min(asked, checks.length);
  const running = playing && at < checks.length;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setAsked(at + 1), at ? CHECK_MS : 1600);
    return () => clearTimeout(timer);
  }, [running, at]);

  const last = checks.length;
  const levels = useMemo(() => Array.from({ length: last + 1 }, (_, n) => climbers.filter((c) => c.steps[at] === n)), [climbers, at, last]);
  const { picture, labels } = useMemo(() => {
    // One size for the whole climb, small enough for the fullest step there will be.
    let gap = Math.min(6.5, Math.sqrt((WIDE * 0.76 * (FLOOR - 4)) / Math.max(1, climbers.length)));
    for (let phase = 1; phase <= last; phase++) for (let n = 1; n <= last; n++) gap = Math.min(gap, Math.sqrt((WIDE * 0.76 * (DEEP - 3)) / Math.max(1, climbers.filter((c) => c.steps[phase] === n).length)));
    gap *= 0.94;
    const across = Math.max(1, Math.floor((WIDE * 0.78) / gap));
    const topOf = (n: number) => n * RISE;
    const frontOf = (n: number) => (n ? -(n - 1) * DEEP : FLOOR);
    const props = levels.map((_, n) => ({ x: 0, y: -1, z: n ? frontOf(n) - DEEP / 2 : FLOOR / 2, w: WIDE, h: topOf(n) + 1, d: n ? DEEP : FLOOR, color: n % 2 ? "#2c3444" : "#343d50" }));
    const pieces = levels.flatMap((level, n) => level.map((c, i) => {
      const row = Math.floor(i / across);
      const inRow = Math.min(across, level.length - row * across);
      const col = i - row * across;
      // The largest stand in the middle of the front row.
      const out = (col % 2 ? 1 : -1) * Math.ceil(col / 2) + (inRow % 2 ? 0 : 0.5);
      return { key: c.company.symbol, id: c.company.symbol, x: 9 + out * gap, y: topOf(n), z: frontOf(n) - 1.6 - gap / 2 - row * gap, w: gap * 0.95, h: gap * 1.15, color: tone(n, last), wait: (i % 40) * 9 };
    }));
    const labels: Label[] = levels.map((level, n) => ({ key: `step${n}`, x: -WIDE / 2 + 1, y: topOf(n) + 0.8, z: n ? frontOf(n) - 1 : FLOOR * 0.55, side: "right", text: <>{n ? `${n} ${n === 1 ? "check" : "checks"}` : "Ground"} <strong className="ml-1">{level.length}</strong></> }));
    // Names for the front of the highest step with anybody on it, as far apart as they can be read.
    const highest = levels.findLastIndex((l) => l.length > 0);
    const used: number[] = [];
    if (at > 0 && highest > 0) for (const p of pieces.filter((p) => p.y === topOf(highest)).slice(0, across)) {
      if (used.some((x) => Math.abs(x - p.x) < (narrow ? 30 : 15))) continue;
      used.push(p.x);
      labels.push({ key: p.key, on: p.key, text: p.key });
    }
    return { picture: { pieces, props, view: { x: 0, y: (last * RISE) / 2 - 2, z: (FLOOR - last * DEEP) / 2 + 5, w: WIDE * 1.12, h: last * RISE + 48, from: [0, 0.62, 1] as [number, number, number] }, ms: 850, hop: 3 }, labels };
  }, [climbers, levels, last, at, narrow]);
  const named = useMemo(() => (open && !labels.some((l) => l.key === open) && climbers.some((c) => c.company.symbol === open) ? [...labels, { key: open, on: open, text: open, tone: "strong" as const }] : labels.map((l) => (l.key === open ? { ...l, tone: "strong" as const } : l))), [labels, open, climbers]);

  const best = Math.max(0, ...climbers.map((c) => c.steps[last]));
  const winners = best ? climbers.filter((c) => c.steps[last] === best) : [];
  const now = at ? checks[at - 1] : null;
  const passed = now ? climbers.filter((c) => c.steps[at] > c.steps[at - 1]).length : 0;
  const unknown = now ? climbers.filter((c) => result(c.company, now).pass === null).length : 0;
  const play = () => { if (at >= last) setAsked(0); setPlaying(!running); };
  const list = (symbol: string) => {
    const c = climbers.find((x) => x.company.symbol === symbol);
    return c && (
      <>
        <p className="font-medium">{c.company.name}</p>
        <p className="mb-1.5 text-muted-foreground">Passes {c.steps[last]} of {last} checks</p>
        <ul className="space-y-0.5">{checks.map((k) => { const r = result(c.company, k); const Icon = r.pass === null ? HelpCircleIcon : r.pass ? CheckIcon : XIcon; return <li key={k.id} className="flex items-center gap-1.5"><Icon className={cn("size-3.5 shrink-0", r.pass ? "text-chart-1" : "text-muted-foreground")} aria-label={r.pass === null ? "Not known" : r.pass ? "Passes" : "Does not pass"} />{r.text}</li>; })}</ul>
      </>
    );
  };
  return (
    <div className="space-y-3">
      <div className="flex min-h-15 flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-lg bg-muted/50 px-4 py-2" aria-live="polite">
        {now ? <><div className="min-w-0"><p className="font-semibold">{now.label}</p><p className="text-xs text-muted-foreground">{now.says}.</p></div><p className="text-sm"><strong className="text-lg tabular-nums">{passed}</strong> of {climbers.length} climb a step{unknown > 0 && <span className="text-muted-foreground"> · {unknown} not known</span>}</p></> : <p className="font-semibold">Everyone starts on the ground</p>}
      </div>
      <Stage shape="person" picture={picture} labels={named} open={open} motion={motion} about={list} onOpen={onOpen} title={`${climbers.length} companies on ${last} steps`} />

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={play}>{running ? <PauseIcon /> : at >= last ? <RotateCcwIcon /> : <PlayIcon />}{running ? "Pause" : at >= last ? "Climb again" : "Go on"}</Button>
        {all.map((c) => {
          const n = checks.indexOf(c);
          const on = n >= 0;
          return (
            <span key={c.id} className={cn("inline-flex items-center overflow-hidden rounded-full border text-xs", on && n === at - 1 && "border-chart-1 bg-chart-1/15", !on && "border-dashed text-muted-foreground")}>
              <button type="button" disabled={!on} aria-current={on && n === at - 1 ? "step" : undefined} onClick={() => { setPlaying(false); setAsked(n + 1); }} className={cn("py-1 pr-1 pl-3", on ? "hover:underline" : "line-through")}>{c.label}</button>
              <button type="button" disabled={on && checks.length === 1} aria-label={on ? `Leave out: ${c.label}` : `Ask again: ${c.label}`} onClick={() => { setPlaying(false); setOff(on ? [...off, c.id] : off.filter((id) => id !== c.id)); setAsked(all.length); }} className="py-1 pr-2.5 pl-1 text-muted-foreground hover:text-foreground disabled:opacity-30">{on ? <XIcon className="size-3" /> : "+"}</button>
            </span>
          );
        })}
      </div>
      {at === last && winners.length > 0 && (
        <p className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="mr-1 text-sm font-medium">{best === last ? "Passed every check:" : `Highest, with ${best} of ${last}:`}</span>
          {winners.slice(0, NAMED).map((c) => <button key={c.company.symbol} type="button" onClick={() => onOpen(c.company.symbol)} className={cn("rounded-full border px-2.5 py-0.5 hover:bg-muted", c.company.symbol === open && "border-chart-1 bg-chart-1/15")}>{c.company.name}</button>)}
          {winners.length > NAMED && <span className="text-muted-foreground">and {winners.length - NAMED} more</span>}
        </p>
      )}
      <p className="text-[11px] text-muted-foreground">{companies.length > MOST_CLIMBERS && `The ${MOST_CLIMBERS} largest of ${companies.length.toLocaleString("en-IN")}. `}Every check counts the same. A figure we do not have is no step up. More steps is not advice to buy.</p>
    </div>
  );
}
