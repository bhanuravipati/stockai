"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { useMotionAllowed } from "@/components/sentiment/use-motion";
import { Button } from "@/components/ui/button";
import type { YearFigures } from "@/lib/company-history";
import { getPeerColumn } from "@/lib/peer-columns";
import { ask, change, figuresAt, glassOf, hasCrane, lookAt, lookNow, measured, MEASURES, moves, rise, stopsOf, weatherOf, type Measure, type Question } from "@/lib/screener/city";
import type { Explored } from "@/lib/screener/explore";
import { familyOf, type Roof } from "@/lib/screener/families";
import { grouped, scaleOf, treemap } from "@/lib/screener/shapes";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";
import { Guide, Questions, TourCard, YearsBar } from "./city-panels";
import { DEEP, makeCity, WIDE, type Block, type Building, type City as Scene } from "./city-scene";
import { MetricSelect, Tip, TintLegend } from "./parts";
import { figure, figures, tintOf, type ChartProps } from "./shared";

const TALLEST = 17;
const FLAT = 0.25;
/** It is always evening here, in the light theme too: the windows tell of the profit, and light needs the dark. */
const NIGHT = true;
const OUTSIDE = "#33363b";

export const LENSES = { business: "The business", price: "Price against peers", years: "Over the years" } as const;
export type Lens = keyof typeof LENSES;

interface Ground { company: Explored; x: number; z: number; w: number; d: number }

/** The companies as a city: a block for each sector or industry, a building for each company. */
export default function City({ companies, chosen, open, onOpen, heightKey, tintKey, lens, questions, question, blockBy, measure, set }: ChartProps & {
  /** What can be asked here. */
  questions: Question[];
  /** What a block holds. */
  blockBy: "sector" | "family" | "industry";
  heightKey: string; tintKey: string; lens: Lens; question: string | null; measure: Measure;
  /** Writes to the page's address. */
  set: (next: Record<string, string | null>) => void;
}) {
  const motion = useMotionAllowed();
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const labels = useRef(new Map<string, HTMLElement>());
  const pick = useRef(onOpen);
  useEffect(() => { pick.current = onOpen; }, [onOpen]);
  const [flat, setFlat] = useState(false);
  const [hover, setHover] = useState<{ id: string; x: number; y: number; width: number } | null>(null);

  const { data: history, error } = useSWR<Record<string, YearFigures[]>>(lens === "years" ? "/api/companies/screen/history" : null, fetcher, { revalidateOnFocus: false });
  const stops = useMemo(() => (history ? stopsOf(companies, history) : []), [companies, history]);
  /** Null is the last one, so the years open where the city stands today. */
  const [stopped, setStopped] = useState<number | null>(null);
  const at = Math.min(stopped ?? stops.length - 1, stops.length - 1);
  const years = useMemo(() => (lens === "years" && history && stops.length > 1 ? { history, stop: stops[at], before: stops[at - 1] } : null), [lens, history, stops, at]);

  const asked = lens === "years" ? undefined : questions.find((q) => q.id === question);
  const inside = useMemo(() => (chosen ? companies.filter((c) => chosen.has(c.symbol)) : companies), [companies, chosen]);
  const answer = useMemo(() => (asked ? ask(asked, inside) : null), [asked, inside]);
  const [step, setStep] = useState(0);

  /** Where everyone stands. It stays through every lens, question and year, so a building can be followed by eye. */
  const { blocks, grounds } = useMemo(() => {
    // The square root, or Reliance alone would cover half the city.
    const room = (c: Explored) => Math.sqrt(Math.max(1, c.marketCap ?? 1));
    const sectors = grouped(companies, (c) => (blockBy === "family" ? (familyOf(c.industry)?.label ?? c.industry) : c[blockBy]), room);
    const blocks: Block[] = [];
    const grounds: Ground[] = [];
    treemap(sectors.map((s) => s.size), { x: -WIDE / 2, y: -DEEP / 2, w: WIDE, h: DEEP }).forEach((t, i) => {
      const [w, d] = [Math.max(0.5, t.w - 2), Math.max(0.5, t.h - 3)];
      blocks.push({ name: sectors[i].name, x: t.x + t.w / 2, z: t.y + t.h / 2, w, d });
      treemap(sectors[i].items.map(room), { x: t.x + 1.5, y: t.y + 2, w: Math.max(0.1, w - 1), h: Math.max(0.1, d - 1) }).forEach((b, n) => {
        const gap = Math.min(b.w, b.h) * 0.16;
        grounds.push({ company: sectors[i].items[n], x: b.x + b.w / 2, z: b.y + b.h / 2, w: b.w - gap, d: b.h - gap });
      });
    });
    return { blocks, grounds };
  }, [companies, blockBy]);

  const stop = years?.stop;
  const before = years?.before;
  const { buildings, tint, tintColumn, tall } = useMemo(() => {
    const tall = getPeerColumn(lens === "price" ? "marketCap" : heightKey)!;
    const tintColumn = lens === "years" ? { ...getPeerColumn("salesGrowth1y")!, label: "Change on the stop before" } : getPeerColumn(lens === "price" ? "peVsIndustry" : tintKey)!;
    const tint = lens === "years" ? tintOf([-50, 50], NIGHT) : tintOf(figures(companies, tintColumn), NIGHT, lens === "price");
    const heights = figures(companies, tall);
    const scale = scaleOf(heights);
    const most = Math.max(0, ...heights);
    // One yardstick for every year, or a rising market would seem to stand still.
    const mostEver = history ? Math.max(1, ...companies.flatMap((c) => stops.map((s) => measured(figuresAt(c, history, s), measure) ?? 0))) : 1;
    const buildings = grounds.map(({ company: c, ...place }): Building => {
      const base = { id: c.symbol, ...place, dark: !!answer && !answer.all.has(c.symbol), roof: lens === "price" ? undefined : familyOf(c.industry)?.roof };
      if (chosen && !chosen.has(c.symbol)) return { ...base, roof: undefined, h: FLAT, color: OUTSIDE, lit: null, crack: 0 };
      if (stop && history) {
        const then = figuresAt(c, history, stop);
        const amount = measured(then, measure);
        const grown = before ? change(amount, measured(figuresAt(c, history, before), measure)) : null;
        return { ...base, h: FLAT + rise(amount, mostEver) * TALLEST, color: tint.of(grown), ...lookAt(c, then) };
      }
      const value = figure(c, tall);
      const h = value === null ? FLAT : FLAT + TALLEST * (tall.format === "cr" ? rise(value, most) : scale.place(value));
      const part = lens === "price" ? glassOf(c) : null;
      return { ...base, h, color: tint.of(figure(c, tintColumn)), ...lookNow(c), crane: lens === "business" && hasCrane(c), weather: lens === "business" ? weatherOf(c) : 0, glass: part && h * part };
    });
    return { buildings, tint, tintColumn, tall };
  }, [lens, heightKey, tintKey, companies, grounds, chosen, answer, history, stops, stop, before, measure]);

  useEffect(() => {
    const place = host.current;
    if (!place) return;
    const held = labels.current;
    const city = makeCity(place, {
      motion,
      label: (name, spot) => { const el = held.get(name); if (el) { el.style.opacity = spot ? "1" : "0"; if (spot) el.style.transform = `translate(${spot.x}px, ${spot.y}px) translate(-50%, 0)`; } },
      onHover: (id, spot) => setHover(id ? { id, ...spot, width: place.clientWidth } : null),
      onPick: (id) => pick.current(id),
    });
    scene.current = city;
    if (!city) setFlat(true);
    return () => { city?.dispose(); scene.current = null; };
  }, [motion]);
  useEffect(() => scene.current?.build(buildings, blocks, NIGHT), [buildings, blocks, motion]);
  useEffect(() => scene.current?.mark(open), [open, motion]);

  const visitBlock = (name: string) => { const b = blocks.find((x) => x.name === name); if (!b) return; const top = Math.max(0, ...buildings.filter((h) => Math.abs(h.x - b.x) < b.w / 2 && Math.abs(h.z - b.z) < b.d / 2).map((h) => h.h)); scene.current?.flyTo({ x: b.x, z: b.z, size: Math.max(b.w, b.d) * 0.8 + top }); };
  const visit = useCallback((symbol: string) => {
    const b = buildings.find((x) => x.id === symbol);
    if (b) scene.current?.flyTo({ x: b.x, z: b.z, tall: b.h, size: Math.max(b.w * 2.4, b.d * 2.4, b.h * 1.5) });
    onOpen(symbol);
  }, [buildings, onOpen]);
  const visitStop = useCallback((n: number, from = answer) => { setStep(n); const s = from?.stops[n]; if (s) visit(s.company.symbol); }, [answer, visit]);
  function askCity(id: string | null) {
    const next = questions.find((q) => q.id === id);
    set({ ask: id });
    if (next) visitStop(0, ask(next, inside)); else { setStep(0); scene.current?.flyTo(null); }
  }
  function look(next: Lens) {
    set({ lens: next === "business" ? null : next, ...(next === "years" && { ask: null }) });
    scene.current?.flyTo(null);
  }
  const moved = useMemo(() => (years && at > 0 ? moves(inside, years.history, measure, stops[0], years.stop) : null), [years, at, inside, measure, stops]);

  /** What stands on the roofs, most common first. */
  const kinds = useMemo(() => { const n = new Map<Roof, number>(); for (const c of companies) { const r = familyOf(c.industry)?.roof; if (r) n.set(r, (n.get(r) ?? 0) + 1); } return [...n].sort((a, b) => b[1] - a[1]).map(([r]) => r); }, [companies]);
  const over = hover && companies.find((c) => c.symbol === hover.id);
  if (flat) return <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">This device cannot draw in 3D. The Explorer shows the same companies.</p>;
  const tipColumns = (lens === "price" ? ["marketCap", "peRatio", "industryPe", "peVsIndustry"] : [tall.key as string, "netMargin", "debtToEquity", "capitalWorkToNetBlock", "aboveAvg200"]).map((k) => getPeerColumn(k)!);
  const then = over && years ? figuresAt(over, years.history, years.stop) : null;
  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex rounded-lg border p-0.5" role="group" aria-label="What the city shows">
          {(Object.keys(LENSES) as Lens[]).map((key) => <button key={key} type="button" aria-pressed={lens === key} onClick={() => look(key)} className={cn("rounded-md px-2.5 py-1 text-xs", lens === key ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>{LENSES[key]}</button>)}
        </div>
        {lens === "business" && <><MetricSelect label="Height" value={heightKey} onChange={(k) => set({ tall: k })} /><MetricSelect label="Colour" value={tintKey} onChange={(k) => set({ tint: k })} /></>}
        {lens === "years" && (
          <div className="flex rounded-lg border p-0.5" role="group" aria-label="Height">
            {(Object.keys(MEASURES) as Measure[]).map((key) => <button key={key} type="button" aria-pressed={measure === key} onClick={() => set({ of: key === "sales" ? null : key })} className={cn("rounded-md px-2.5 py-1 text-xs", measure === key ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>{MEASURES[key]}</button>)}
          </div>
        )}
      </div>
      {lens !== "years" && <Questions questions={questions} asked={asked ?? null} count={answer?.all.size ?? 0} onAsk={askCity} />}

      <div ref={host} className="dark relative h-[56svh] min-h-80 overflow-hidden rounded-lg bg-linear-to-b from-[#0b1222] to-[#1c2436] text-foreground md:h-[68svh]" role="group" aria-label={`${companies.length} companies as buildings in ${blocks.length} ${blockBy === "sector" ? "sectors" : "industries"}. The table below holds the same companies.`}>
        {blocks.map((b) => (
          <span key={b.name} ref={(el) => { if (el) labels.current.set(b.name, el); else labels.current.delete(b.name); }} className="pointer-events-none absolute top-0 left-0 rounded-full bg-background/80 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap opacity-0">{b.name}</span>
        ))}
        <Guide kinds={kinds} lens={lens} height={tall.label} measure={MEASURES[measure]} />
        {over && hover && <Tip company={over} columns={tipColumns} figures={years ? then : undefined} when={years?.stop.label} x={hover.x} y={hover.y} width={hover.width} />}
        {asked && answer && <TourCard key={asked.id} question={asked} answer={answer} step={Math.min(step, Math.max(0, answer.stops.length - 1))} motion={motion} onStep={visitStop} onClose={() => askCity(null)} />}
        {lens === "years" && !years && <p className="absolute inset-x-0 bottom-6 text-center text-sm">{error ? extractErrorMessage(error, "The past years are not available") : history ? "No past years are saved for these companies yet." : "Reading the past years…"}</p>}
      </div>

      {years && <YearsBar stops={stops} at={at} motion={motion} onStop={setStopped} measure={MEASURES[measure]} moved={moved} onVisit={visit} />}
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="secondary" onClick={() => scene.current?.flyTo(null)}>Whole city</Button>
        {blocks.map((b) => <Button key={b.name} size="sm" variant="outline" onClick={() => visitBlock(b.name)}>{b.name}</Button>)}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TintLegend tint={tint} column={tintColumn} />
        <p className="text-[11px] text-muted-foreground">Drag to turn, right-drag to move, Ctrl and wheel to zoom. Click a building to open it.</p>
      </div>
    </div>
  );
}
