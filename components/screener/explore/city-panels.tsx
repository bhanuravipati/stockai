"use client";

import { useEffect, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, PauseIcon, PlayIcon, TrendingDownIcon, TrendingUpIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type Answer, type Move, type Question, type Stop } from "@/lib/screener/city";
import { ROOFS, type Roof } from "@/lib/screener/families";
import { cn } from "@/lib/utils";
import type { Lens } from "./city";

const STOP_MS = 6000;
const YEAR_MS = 2000;

/** A small drawing for each thing a building says. */
const SIGNS = {
  height: <><rect x="4" y="9" width="6" height="11" fill="#5c7ca8" /><rect x="12" y="3" width="8" height="17" fill="#5c7ca8" /></>,
  width: <><rect x="2" y="6" width="13" height="14" fill="#5c7ca8" /><rect x="18" y="6" width="4" height="14" fill="#5c7ca8" /></>,
  light: <><rect x="5" y="2" width="14" height="18" fill="#3b4a63" />{[4, 9, 14].flatMap((y) => [7.5, 13].map((x) => <rect key={`${x}${y}`} x={x} y={y} width="3.5" height="3" fill="#ffc766" />))}</>,
  crack: <><rect x="5" y="2" width="14" height="18" fill="#3b4a63" /><path d="M9 20l2-4-2.500-3 2-3M16 20l-2-3 1.500-3" stroke="#ff5a2b" strokeWidth="1.600" fill="none" /></>,
  crane: <><rect x="5" y="12" width="12" height="8" fill="#3b4a63" /><path d="M8 12V3h13M18 3v5" stroke="#f2b632" strokeWidth="1.800" fill="none" /></>,
  weather: <><circle cx="7" cy="8" r="4" fill="#ffd35c" /><circle cx="16" cy="11" r="3.500" fill="#8d99ab" /><circle cx="19.500" cy="12" r="2.500" fill="#8d99ab" /><path d="M15 16v4M19 16v4" stroke="#8d99ab" strokeWidth="1.200" /></>,
  glass: <><rect x="7" y="10" width="10" height="10" fill="#5c7ca8" /><rect x="7" y="3" width="10" height="7" fill="#a9dcff" fillOpacity=".25" /><path d="M6 3h12" stroke="#c8eaff" strokeWidth="1.800" /></>,
  colour: <><rect x="3" y="6" width="5" height="14" fill="#f0605f" /><rect x="9.500" y="6" width="5" height="14" fill="#4a4a4a" /><rect x="16" y="6" width="5" height="14" fill="#6aabf1" /></>,
};
type Sign = [keyof typeof SIGNS, string, string];

function signsOf(lens: Lens, height: string, measure: string): Sign[] {
  const light: Sign = ["light", "Lit windows", "Profit margin. All dark means a loss"];
  const crack: Sign = ["crack", "Cracked base", "Debt above the owners' money. Not shown for finance"];
  if (lens === "price") return [
    ["height", "Height and width", "Market value"],
    ["glass", "Glass line", "How tall it would be at its industry's usual P/E. Above the roof: cheaper than its peers. Below: dearer"],
    ["colour", "Colour", "Blue is cheaper than its industry, red dearer. Cheap can have a good reason"],
    light, crack,
  ];
  if (lens === "years") return [["height", "Height", `${measure} that year`], ["colour", "Colour", "Blue grew on the stop before, red shrank"], light, crack, ["width", "Width", "Market value now, so everyone keeps their place"]];
  return [["height", "Height", height], ["width", "Width", "Market value"], light, crack, ["crane", "Crane", "15% or more of its plants still being built"], ["weather", "Sun or rain", "Price 8% or more above or below its 200-day average"]];
}

export function Guide({ kinds, lens, height, measure }: { kinds: Roof[]; lens: Lens; height: string; measure: string }) {
  return (
    <details className="absolute top-3 left-3 z-10 max-w-60 rounded-lg border bg-background/85 text-xs backdrop-blur-sm">
      <summary className="cursor-pointer px-3 py-2 font-medium">How to read a building</summary>
      <ul className="max-h-[40svh] space-y-2 overflow-y-auto px-3 pb-3">
        {lens !== "price" && kinds.length > 0 && (
          <li>
            <strong className="font-medium">On the roof: the kind of business</strong>
            {kinds.map((k) => <span key={k} className="block text-muted-foreground">{ROOFS[k]}</span>)}
          </li>
        )}
        {signsOf(lens, height, measure).map(([sign, name, text]) => (
          <li key={name} className="flex gap-2">
            <svg viewBox="0 0 24 22" className="mt-0.5 size-6 shrink-0" aria-hidden>{SIGNS[sign]}</svg>
            <span><strong className="font-medium">{name}</strong><span className="block text-muted-foreground">{text}</span></span>
          </li>
        ))}
      </ul>
      {lens === "business" && <p className="px-3 pb-3 text-muted-foreground">Cranes and weather appear when you come closer.</p>}
    </details>
  );
}

export function Questions({ questions, asked, count, onAsk }: { questions: Question[]; asked: Question | null; count: number; onAsk: (id: string | null) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs text-muted-foreground">Ask the city</span>
      {questions.map((q) => (
        <button key={q.id} type="button" aria-pressed={asked?.id === q.id} title={q.query} onClick={() => onAsk(asked?.id === q.id ? null : q.id)} className={cn("rounded-full border px-2.5 py-1 text-xs hover:bg-muted", asked?.id === q.id && "border-chart-1 bg-chart-1/15 font-medium")}>
          {q.label}{asked?.id === q.id && <span className="ml-1.5 tabular-nums">{count}</span>}
        </button>
      ))}
    </div>
  );
}

/** The best few answers, one after another. It goes on by itself only after the person presses play. */
export function TourCard({ question, answer, step, motion, onStep, onClose }: { question: Question; answer: Answer; step: number; motion: boolean; onStep: (n: number) => void; onClose: () => void }) {
  const [playing, setPlaying] = useState(false);
  const last = step >= answer.stops.length - 1;
  const running = playing && !last;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => onStep(step + 1), STOP_MS);
    return () => clearTimeout(timer);
  }, [running, step, onStep]);
  const stop = answer.stops[step];
  return (
    <section aria-label={question.label} aria-live="polite" className="absolute inset-x-3 bottom-3 z-10 mx-auto max-w-xl rounded-lg border bg-background/90 p-3 text-xs backdrop-blur-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="text-muted-foreground"><strong className="font-medium text-foreground">{question.label}</strong><span className="block">{question.query.replaceAll(" AND ", ", ")}</span></p>
        <Button size="icon" variant="ghost" className="size-6" aria-label="End the tour" onClick={onClose}><XIcon className="size-3.5" /></Button>
      </div>
      {!stop ? <p className="mt-2 text-sm">No company on this screen fits. Loosen a filter to let more in.</p> : (
        <div className="mt-2 flex items-center gap-2">
          <Button size="icon" variant="outline" className="size-7 shrink-0" disabled={step === 0} aria-label="The one before" onClick={() => { setPlaying(false); onStep(step - 1); }}><ChevronLeftIcon className="size-4" /></Button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{step + 1} of {answer.stops.length} · {stop.company.name}</p>
            <p className="text-muted-foreground">{stop.why}</p>
          </div>
          {motion && !last && <Button size="icon" variant="ghost" className="size-7 shrink-0" aria-label={running ? "Pause the tour" : "Play the tour"} onClick={() => setPlaying(!running)}>{running ? <PauseIcon className="size-4" /> : <PlayIcon className="size-4" />}</Button>}
          <Button size="icon" variant="outline" className="size-7 shrink-0" disabled={last} aria-label="The next one" onClick={() => { setPlaying(false); onStep(step + 1); }}><ChevronRightIcon className="size-4" /></Button>
        </div>
      )}
    </section>
  );
}

function Movers({ title, list, up, onVisit }: { title: string; list: Move[]; up: boolean; onVisit: (symbol: string) => void }) {
  const Icon = up ? TrendingUpIcon : TrendingDownIcon;
  return (
    <div className="min-w-0">
      <h4 className="mb-1 flex items-center gap-1.5 text-xs font-medium"><Icon className={cn("size-3.5", up ? "text-gain" : "text-loss")} aria-hidden />{title}</h4>
      <ol>
        {list.map(({ company, from, to }) => (
          <li key={company.symbol}><button type="button" onClick={() => onVisit(company.symbol)} className="flex w-full justify-between gap-3 rounded px-1 py-1 text-left text-xs hover:bg-muted"><span className="truncate">{company.name}</span><span className="shrink-0 text-muted-foreground tabular-nums">place {from} → <span className="text-foreground">{to}</span></span></button></li>
        ))}
        {list.length === 0 && <li className="px-1 text-xs text-muted-foreground">Nobody</li>}
      </ol>
    </div>
  );
}

export function YearsBar({ stops, at, motion, onStop, measure, moved, onVisit }: {
  stops: Stop[]; at: number; motion: boolean; onStop: (n: number) => void; measure: string;
  moved: { up: Move[]; down: Move[]; among: number } | null; onVisit: (symbol: string) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const last = at >= stops.length - 1;
  const running = playing && !last;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => onStop(at + 1), YEAR_MS);
    return () => clearTimeout(timer);
  }, [running, at, onStop]);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <Button size="icon" className="shrink-0" aria-label={running ? "Pause" : "Play the years"} onClick={() => { if (running) return setPlaying(false); if (last) onStop(0); setPlaying(true); }}>{running ? <PauseIcon /> : <PlayIcon />}</Button>
        <div className="flex-1">
          <input type="range" min={0} max={stops.length - 1} step={1} value={at} aria-label="Year" aria-valuetext={stops[at].label} onChange={(e) => { setPlaying(false); onStop(Number(e.target.value)); }} className="block w-full accent-chart-1" />
          <div className="flex justify-between text-xs tabular-nums" aria-hidden>
            {stops.map((s, i) => <button key={s.label} type="button" tabIndex={-1} onClick={() => { setPlaying(false); onStop(i); }} className={i === at ? "font-semibold" : "text-muted-foreground"}>{s.label}</button>)}
          </div>
        </div>
      </div>
      {moved ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Movers title={`Climbed most by ${measure.toLowerCase()}`} list={moved.up} up onVisit={onVisit} />
          <Movers title={`Fell most by ${measure.toLowerCase()}`} list={moved.down} up={false} onVisit={onVisit} />
        </div>
      ) : <p className="text-xs text-muted-foreground">Press play, or move to a later year to see who climbed and who fell.</p>}
      <p className="text-[11px] text-muted-foreground">
        {moved && `Places among the ${moved.among.toLocaleString("en-IN")} companies here with figures from ${stops[0].label} on, ${stops[0].label} to ${stops[at].label}. `}
        FY26 is April 2025 to March 2026. Now is the last 12 months. Mergers and demergers cause some of the largest jumps. These companies pass your screen today, so those that failed since are missing.{!motion && " Your device asks for less motion, so the years change without movement."}
      </p>
    </div>
  );
}
