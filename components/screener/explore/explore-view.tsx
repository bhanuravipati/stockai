"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import { XIcon } from "lucide-react";
import { PeerComparisonTable } from "@/components/company/peer-comparison-table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatChartValue, getPeerColumn, type PeerColumnDef } from "@/lib/peer-columns";
import { compileScreen, evaluateRow } from "@/lib/screener";
import { loadBoard, metricsOf, readBoard, saveBoard, STARTER, writeBoard, type BoardChart } from "@/lib/screener/board";
import { CITY_KEYS, keysOf, QUESTIONS } from "@/lib/screener/city";
import { conditionsOf, funnel, isPicked, NOTHING_PICKED, readPicked, unpack, withValue, writePicked, type ExploreWire, type Picked } from "@/lib/screener/explore";
import { boardOf, choiceQuery, leadOf, linesOf, nameOf, sidesOf, type Choice } from "@/lib/screener/families";
import { OWN } from "@/lib/screener/pictures";
import { VALUE_KEYS } from "@/lib/screener/value";
import { WORLD_KEYS } from "@/lib/screener/worlds";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";
import { Board } from "./board";
import { BookYears } from "./book-years";
import { CompanyPanel, MOST_PINS, PANEL_KEYS } from "./company-panel";
import { Filters, Funnel } from "./filters";
import { Heatmap } from "./heatmap";
import { Lines } from "./lines";
import { MarketMap } from "./market-map";
import { OwnPicture } from "./own-picture";
import { MetricSelect } from "./parts";
import { figure, toggled, withRange, type ChartProps } from "./shared";
import { Industries } from "./small-charts";

// In its own chunk, so three.js is loaded only by those who open the 3D market.
const World = dynamic(() => import("./worlds/world"), { ssr: false, loading: () => <Skeleton className="h-[68svh] min-h-96" /> });

export type ExploreMode = "explorer" | "board" | "city";
const PICTURES = { map: "Map", heat: "Heatmap", book: "Book value", lines: "Lines" } as const;
const ROWS = 50;

/** One part of the page's address. Written without asking the server for the page again. */
function useAddress() {
  const params = useSearchParams();
  const set = useCallback((next: Record<string, string | null>) => {
    const now = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(next)) if (value) now.set(key, value); else now.delete(key);
    window.history.replaceState(null, "", `${window.location.pathname}?${now}`);
  }, []);
  return [params, set] as const;
}

export function ExploreView({ query, choice, mode, columns, onQuery }: {
  query: string;
  /** The industry filter. Give the view a new key when it changes: every chart starts anew. */
  choice: Choice;
  mode: ExploreMode; columns: PeerColumnDef[];
  /** A slider was let go: the query is written anew. */
  onQuery: (query: string) => void;
}) {
  const [params, set] = useAddress();
  const metric = (name: string, usual: string) => { const key = params.get(name); return key && getPeerColumn(key) ? key : usual; };
  const lead = leadOf(choice);
  const narrowed = choice.families.length > 0;
  const [sides, lineKeys, starter] = useMemo(() => [sidesOf(lead), linesOf(lead), lead ? boardOf(lead) : STARTER], [lead]);
  const questions = useMemo(() => (lead?.money ? lead.ideas : [...(lead?.ideas ?? []), ...QUESTIONS.filter((q) => !lead?.ideas.some((i) => i.label === q.label))].slice(0, 7)), [lead]);
  const panelKeys = useMemo(() => [...new Set([...PANEL_KEYS, ...(lead?.watch ?? ["roce"]), ...sides.map((s) => s.key)])], [lead, sides]);
  const [x, y, size, tint, tall] = [metric("x", lead?.map[0] ?? "peRatio"), metric("y", lead?.map[1] ?? "roce"), metric("size", "marketCap"), metric("tint", "return1y"), metric("tall", lead?.tall ?? "revenue")];
  const pictures: Record<string, string> = lead ? { map: PICTURES.map, own: OWN[lead.own].label, heat: PICTURES.heat, book: PICTURES.book, lines: PICTURES.lines } : PICTURES;
  const pic = params.get("pic");
  const picture = pic && Object.hasOwn(pictures, pic) ? pic : "map";
  const open = params.get("co");
  const [lensText, ofText] = [params.get("lens"), params.get("of")];
  const lens = lensText === "price" || lensText === "years" ? lensText : "business";
  const measure = ofText === "profit" || ofText === "value" ? ofText : "sales";
  /** Links from before there were other worlds point into the city. */
  const worldText = params.get("world");
  const world = worldText === "follow" || worldText === "value" || worldText === "stairs" || worldText === "coins" || worldText === "race" || worldText === "city" ? worldText : ["lens", "ask", "tall"].some((k) => params.has(k)) ? "city" : "follow";
  const pinned = useMemo(() => (params.get("pins") ?? "").split(",").filter(Boolean).slice(0, MOST_PINS), [params]);
  const pickedText = params.get("sel");
  const picked = useMemo(() => readPicked(pickedText), [pickedText]);

  const boardText = params.get("board");
  const [kept, setKept] = useState<string | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- what this browser kept is unknown on the server
  useEffect(() => setKept(loadBoard(lead?.key)), [lead]);
  const [charts, setCharts] = useState<BoardChart[] | null>(null);
  const board = charts ?? readBoard(boardText) ?? readBoard(kept) ?? readBoard(starter)!;
  function changeBoard(next: BoardChart[]) {
    setCharts(next); // with their ids, so a chart that moves is not made anew
    const text = writeBoard(next);
    saveBoard(text, lead?.key);
    set({ board: text });
  }

  const keys = [...new Set(["marketCap", x, y, size, tint, tall, ...panelKeys, ...lineKeys, ...columns.map((c) => c.key as string), ...(lead ? OWN[lead.own].keys : []), ...board.flatMap(metricsOf), ...(mode === "city" ? [...CITY_KEYS, ...WORLD_KEYS, ...VALUE_KEYS, ...keysOf(questions)] : [])])].sort().join(",");
  const { data, error } = useSWR<ExploreWire>(`/api/companies/screen/explore?q=${encodeURIComponent(query)}&keys=${keys}${choiceQuery(choice)}`, fetcher, { revalidateOnFocus: false, keepPreviousData: true, refreshInterval: 5 * 60 * 1000 });

  const conditions = useMemo(() => { const c = compileScreen(query); return c.ok ? conditionsOf(c.plan.ast, query) : []; }, [query]);
  /** What a slider says while it moves. Belongs to one query, so a new query starts without it. */
  const [slid, setSlid] = useState<{ query: string; index: number; value: number } | null>(null);
  const moving = slid?.query === query ? slid : null;
  const values = conditions.map((c, i) => (moving?.index === i ? moving.value : (c.slider?.value ?? 0)));
  const asked = moving ? withValue(query, conditions[moving.index].slider!, moving.value) : query;
  const live = useMemo(() => { const c = compileScreen(asked); return c.ok ? conditionsOf(c.plan.ast, asked) : []; }, [asked]);

  /** What the query asks about; the last answer may lack it for a moment. */
  const { needs, from } = useMemo(() => { const c = compileScreen(query); return { needs: c.ok ? c.plan.metricKeys : [], from: nameOf(choice) || (c.ok && c.plan.sector?.yahooSector) || "All companies" }; }, [query, choice]);
  const pool = useMemo(() => (data ? unpack(data) : []), [data]);
  const steps = useMemo(() => funnel(pool, live), [pool, live]);
  const { companies, ghosts } = useMemo(() => {
    const failed = pool.map((c) => live.filter((l) => !evaluateRow(l.node, c)).length);
    return { companies: pool.filter((_, i) => failed[i] === 0), ghosts: pool.filter((_, i) => failed[i] === 1) };
  }, [pool, live]);

  const inRanges = useMemo(() => {
    const ranges = Object.entries(picked.ranges).map(([key, range]) => ({ column: getPeerColumn(key)!, range }));
    return companies.filter((c) => ranges.every(({ column, range }) => { const v = figure(c, column); return v !== null && v >= range[0] && v <= range[1]; }));
  }, [companies, picked]);
  const shown = useMemo(() => (picked.industries.length ? inRanges.filter((c) => picked.industries.includes(c.industry)) : inRanges), [inRanges, picked]);
  const chosen = useMemo(() => (isPicked(picked) ? new Set(shown.map((c) => c.symbol)) : null), [picked, shown]);
  const top = useMemo(() => [...shown].sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0)).slice(0, ROWS), [shown]);

  function done() {
    if (!moving) return;
    if (asked !== query) onQuery(asked); else setSlid(null);
  }
  const onPick = useCallback((next: Picked) => set({ sel: writePicked(next) }), [set]);
  const onOpen = useCallback((symbol: string | null) => set({ co: symbol }), [set]);
  const onZoom = useCallback((zoom: string | null) => set({ zoom }), [set]);
  const find = (symbol: string | null) => pool.find((c) => c.symbol === symbol) ?? null;

  if (error && !data) return <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">{extractErrorMessage(error, "Failed to run screen")}</p>;
  if (!data || needs.some((k) => !data.keys.includes(k))) return <div className="space-y-3"><Skeleton className="h-16" /><Skeleton className="h-[34rem]" />{/* As tall as what comes, or the page would jump up when another industry is chosen. */}<div className="h-[60rem]" /></div>;

  const single = new Set(pool.map((c) => c.industry)).size < 2;
  const shared: ChartProps = { companies, chosen, picked, onPick, open, onOpen };
  const panel = <CompanyPanel company={find(open) ?? (pinned.length ? null : (top[0] ?? null))} canClose={!!open} pins={pinned.flatMap((s) => find(s) ?? [])} among={narrowed ? pool : companies} against={narrowed ? `the ${pool.length} in ${nameOf(choice)}` : "the companies on this screen"} sides={sides} keys={panelKeys} onOpen={onOpen} onPins={(symbols) => set({ pins: symbols.join(",") })} />;
  const filters = <Filters conditions={conditions} values={values} pool={pool} steps={steps} onSlide={(index, value) => setSlid({ query, index, value })} onDone={done} />;
  return (
    <div className="space-y-3">
      <Funnel from={from} total={pool.length} steps={steps} />
      <div className="flex min-h-8 flex-wrap items-center gap-1.5 text-xs" aria-live="polite">
        <span className="mr-1 text-sm"><strong className="tabular-nums">{shown.length.toLocaleString("en-IN")}</strong> {chosen ? `of ${companies.length.toLocaleString("en-IN")} ` : ""}{companies.length === 1 ? "company" : "companies"}</span>
        {Object.entries(picked.ranges).map(([key, [low, high]]) => {
          const c = getPeerColumn(key)!;
          const text = low <= -1e14 ? `up to ${formatChartValue(c, high)}` : high >= 1e14 ? `from ${formatChartValue(c, low)}` : `${formatChartValue(c, low)} to ${formatChartValue(c, high)}`;
          return <Chip key={key} text={`${c.label} ${text}`} onRemove={() => onPick(withRange(picked, key, null))} />;
        })}
        {picked.industries.map((i) => <Chip key={i} text={i} onRemove={() => onPick(toggled(picked, i))} />)}
        {chosen && <Button size="sm" variant="ghost" onClick={() => onPick(NOTHING_PICKED)}>Clear all</Button>}
      </div>

      {companies.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{pool.length ? "Nobody passes all of these. Move a slider to let some in." : "No company is in both this sector and this industry. Change one of them."}</p>}

      {mode === "explorer" && (
        <div className="grid gap-3 lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)_18rem]">
          <div className="order-2 space-y-3 lg:order-1">
            {filters}
            {!single && <section className="rounded-xl border bg-card p-4">
              <h3 className="mb-2 text-sm font-medium">Industries <span className="font-normal text-muted-foreground">by {getPeerColumn(y)!.label}</span></h3>
              <div className="h-72"><Industries {...shared} companies={inRanges} metricKey={y} /></div>
            </section>}
          </div>
          <section className="order-1 flex flex-col rounded-xl border bg-card p-4 lg:order-2">
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="flex rounded-lg border p-0.5" role="group" aria-label="Picture">
                {Object.entries(pictures).map(([key, label]) => <button key={key} type="button" aria-pressed={picture === key} onClick={() => set({ pic: key === "map" ? null : key })} className={cn("rounded-md px-2.5 py-1 text-xs", picture === key ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>{label}</button>)}
              </div>
              {picture === "map" && <><MetricSelect label="Across" value={x} onChange={(k) => set({ x: k })} /><MetricSelect label="Up" value={y} onChange={(k) => set({ y: k })} /><MetricSelect label="Size" value={size} onChange={(k) => set({ size: k })} /></>}
              {(picture === "map" || picture === "heat") && <MetricSelect label="Colour" value={tint} onChange={(k) => set({ tint: k })} />}
            </div>
            <div className="h-[30rem] shrink-0 lg:h-auto lg:min-h-[34rem] lg:flex-1">
              {picture === "own" && lead ? <OwnPicture {...shared} own={lead.own} /> : picture === "heat" ? <Heatmap {...shared} tintKey={tint} /> : picture === "book" ? <BookYears {...shared} /> : picture === "lines" ? <Lines {...shared} keys={lineKeys} /> : <MarketMap {...shared} ghosts={moving ? ghosts : undefined} xKey={x} yKey={y} sizeKey={size} tintKey={tint} zoom={params.get("zoom")} onZoom={onZoom} />}
            </div>
          </section>
          <aside className="order-3 lg:col-span-2 xl:col-span-1">{panel}</aside>
        </div>
      )}
      {mode !== "explorer" && (
        <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_18rem]">
          {mode === "board"
            ? <Board {...shared} starter={starter} lineKeys={lineKeys} charts={board} onChange={changeBoard} inRanges={inRanges} />
            : <World {...shared} world={world} trade={params.get("trade")} styleId={params.get("style")} mix={params.get("mix")} weighing={params.get("weigh") === "1"} off={params.get("off")} heightKey={tall} tintKey={tint} lens={lens} questions={questions} question={params.get("ask")} blockBy={choice.families.length > 1 ? "family" : narrowed ? "industry" : "sector"} measure={measure} set={set} />}
          <aside className="space-y-3 xl:sticky xl:top-32">{panel}{filters}</aside>
        </div>
      )}

      <section className="rounded-xl border bg-card p-4">
        <h3 className="mb-3 text-sm font-medium">{shown.length > ROWS ? `The ${ROWS} largest of these ${shown.length.toLocaleString("en-IN")} companies` : "These companies"}</h3>
        <PeerComparisonTable companies={top} columns={columns} />
      </section>

      {/* In sight whichever chart the group was picked in, as the list of what is picked is above them all. */}
      {chosen && (
        <div className="pointer-events-none sticky bottom-4 z-20 flex justify-center">
          <div className="pointer-events-auto flex items-center gap-2 rounded-full border bg-popover py-1 pr-1 pl-4 text-xs text-popover-foreground shadow-lg">
            <span className="tabular-nums">{shown.length.toLocaleString("en-IN")} of {companies.length.toLocaleString("en-IN")} selected</span>
            <Button size="sm" variant="secondary" className="h-7 rounded-full text-xs" onClick={() => onPick(NOTHING_PICKED)}><XIcon className="size-3.5" />Clear selection</Button>
          </div>
        </div>
      )}
    </div>
  );
}

const Chip = ({ text, onRemove }: { text: string; onRemove: () => void }) => (
  <button type="button" onClick={onRemove} className="inline-flex items-center gap-1 rounded-full border border-chart-1/40 bg-chart-1/10 px-2 py-0.5 hover:bg-chart-1/20">
    {text}<XIcon className="size-3" aria-label="Remove" />
  </button>
);
