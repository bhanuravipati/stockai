"use client";

import { useCallback, useMemo, useState } from "react";
import useSWR from "swr";
import { median } from "@/lib/sentiment/numbers";
import type { YearFigures } from "@/lib/company-history";
import { formatChartValue, getPeerColumn } from "@/lib/peer-columns";
import type { Explored } from "@/lib/screener/explore";
import { OWN, rowsOf, rupees, span, type Own, type OwnRow } from "@/lib/screener/pictures";
import { scaleOf } from "@/lib/screener/shapes";
import { fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";
import { Tip } from "./parts";
import { figure, figures, spotOf, useCanvas, type ChartProps, type Draw } from "./shared";

type Bars = Exclude<Own, "stretch">;
const NOTHING: Record<string, YearFigures[]> = {};
const LEGEND: Record<Bars, [string, string][]> = {
  loop: [["Suppliers wait", "bg-chart-7"], ["In stock", "bg-chart-1"], ["With customers", "bg-chart-3"]],
  people: [["Sales", "bg-chart-1/30"], ["Kept as profit", "bg-chart-1"]],
  interest: [["Goes to lenders", "bg-chart-1"]],
  cycle: [["Worst to best year", "bg-chart-1/30"], ["Last 12 months", "bg-chart-1"]],
};
const MIDDLE: Record<Bars, (v: number) => string> = {
  loop: (v) => `${Math.round(v)} days`,
  people: (v) => `${rupees(-v)} lakh of profit each`,
  interest: (v) => `₹${Math.round(v)}`,
  cycle: (v) => `${rupees(-v)} in its worst year`,
};

/** The picture made for one industry's trade. */
export function OwnPicture({ own, ...shared }: ChartProps & { own: Own }) {
  return own === "stretch" ? <Stretch {...shared} /> : <Rows {...shared} own={own} />;
}

function Rows({ own, companies, chosen, open, onOpen }: ChartProps & { own: Bars }) {
  const { data, error, isLoading } = useSWR<Record<string, YearFigures[]>>(own === "cycle" ? "/api/companies/screen/history" : null, fetcher, { revalidateOnFocus: false });
  const inside = useMemo(() => (chosen ? companies.filter((c) => chosen.has(c.symbol)) : companies), [companies, chosen]);
  const { rows, middle, known } = useMemo(() => rowsOf(own, inside, data ?? NOTHING), [own, inside, data]);
  const [low, high] = useMemo(() => span(own, rows), [own, rows]);
  const at = (v: number) => (Math.min(high, Math.max(low, v)) - low) / (high - low) * 100;
  if (isLoading) return <p className="text-xs text-muted-foreground">Reading the past years…</p>;
  if (error) return <p className="text-xs text-muted-foreground">The past years are not available now.</p>;
  if (!rows.length) return <p className="text-xs text-muted-foreground">No company here has these figures.</p>;
  return (
    <div className="@container flex h-full min-h-0 flex-col gap-2">
      <p className="text-xs text-muted-foreground">{OWN[own].about}</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]" aria-label="Colours">
        {LEGEND[own].map(([name, color]) => <li key={name} className="flex items-center gap-1.5"><span className={cn("size-2.5 rounded-sm", color)} aria-hidden />{name}</li>)}
      </ul>
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
        {rows.map((r) => (
          <li key={r.company.symbol}>
            <button type="button" aria-pressed={open === r.company.symbol} title={describe(own, r)} onClick={() => onOpen(r.company.symbol)} className={cn("grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded px-1 py-1 text-left text-xs hover:bg-muted @md:grid-cols-[minmax(0,3fr)_minmax(0,5fr)_7.5rem]", open === r.company.symbol && "bg-muted")}>
              <span className="truncate">{r.company.name}</span>
              <span className="relative order-last col-span-2 h-3 @md:order-none @md:col-span-1" aria-hidden><Bar own={own} marks={r.marks} at={at} />{end(own, r) > high && <span className="absolute inset-y-0 right-0 flex w-5 items-center justify-end bg-linear-to-l from-card via-card to-transparent leading-none">»</span>}</span>
              <span className="text-right tabular-nums">{r.text}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-muted-foreground">
        {rows.some((r) => end(own, r) > high) && "» goes on past the edge. "}{known > rows.length ? `The ${rows.length} largest, best first. ` : "Best first. "}{middle !== null && `The middle one of ${known}: ${MIDDLE[own](middle)}.`}
      </p>
    </div>
  );
}

/** Where its bar would end. */
const end = (own: Bars, { marks }: OwnRow) => (own === "loop" ? marks[0] + marks[1] : own === "cycle" ? marks[1] : marks[0]);

function describe(own: Bars, { marks }: OwnRow): string {
  if (own === "loop") return `Stock ${Math.round(marks[0])} days, customers ${Math.round(marks[1])}, suppliers ${Math.round(marks[2])}`;
  if (own === "people") return `Sales ${rupees(marks[0])} lakh and profit ${rupees(marks[1])} lakh for each employee`;
  if (own === "interest") return `₹${Math.round(marks[0])} of each ₹100 of operating profit goes to lenders`;
  return `Of each ₹100 of sales it kept ${rupees(marks[0])} to ${rupees(marks[1])}; ${rupees(marks[2])} in the last 12 months`;
}

function Bar({ own, marks, at }: { own: Bars; marks: number[]; at: (v: number) => number }) {
  const part = (from: number, to: number, className: string) => <span className={cn("absolute inset-y-0.5 rounded-[2px]", className)} style={{ left: `${at(from)}%`, width: `max(1px, calc(${at(to) - at(from)}% - 1px))` }} />;
  const zero = <span className="absolute inset-y-0 w-px bg-border" style={{ left: `${at(0)}%` }} />;
  if (own === "loop") {
    const [stock, customers, suppliers, days] = marks;
    return <>{part(-suppliers, 0, "bg-chart-7")}{part(0, stock, "bg-chart-1")}{part(stock, stock + customers, "bg-chart-3")}{zero}<span className="absolute -inset-y-0.5 w-0.5 rounded bg-foreground ring-1 ring-card" style={{ left: `${at(days)}%` }} /></>;
  }
  if (own === "people") return <>{part(0, marks[0], "bg-chart-1/30")}{part(Math.min(0, marks[1]), Math.max(0, marks[1]), marks[1] < 0 ? "bg-loss" : "bg-chart-1")}{zero}</>;
  if (own === "interest") return <><span className="absolute inset-0.5 rounded-[2px] bg-muted-foreground/15" />{part(0, marks[0], "bg-chart-1")}</>;
  const [lowest, highest, now, ...years] = marks;
  return (
    <>
      {zero}{part(lowest, highest, "bg-chart-1/30")}
      {years.map((y, i) => <span key={i} className="absolute top-1/2 size-1 -translate-1/2 rounded-full bg-foreground/60" style={{ left: `${at(y)}%` }} />)}
      <span className="absolute top-1/2 size-2.5 -translate-1/2 rounded-full bg-chart-1 ring-2 ring-card" style={{ left: `${at(now)}%` }} />
    </>
  );
}

/* ---- Lenders ---- */

const [ACROSS, UP, RETURN] = ["assetsToEquity", "roa", "roe"].map((k) => getPeerColumn(k)!);
const CURVES = [5, 10, 15, 20];
const [LEFT, RIGHT, TOP, BOTTOM] = [48, 40, 30, 32];

function Stretch({ companies, chosen, open, onOpen }: ChartProps) {
  const [hover, setHover] = useState<{ company: Explored; x: number; y: number } | null>(null);
  const xs = useMemo(() => scaleOf(figures(companies, ACROSS)), [companies]);
  const ys = useMemo(() => scaleOf(figures(companies, UP)), [companies]);
  const dots = useMemo(() => {
    const most = Math.max(1, ...companies.map((c) => c.marketCap ?? 0));
    return companies.flatMap((company) => {
      const [x, y] = [figure(company, ACROSS), figure(company, UP)];
      return x === null || y === null ? [] : [{ company, x: xs.place(x), y: ys.place(y), r: 4 + 20 * Math.sqrt((company.marketCap ?? 0) / most) }];
    }).sort((a, b) => b.r - a.r);
  }, [companies, xs, ys]);
  const draw = useCallback<Draw>((ctx, width, height, ink) => {
    const px = (p: number) => LEFT + p * (width - LEFT - RIGHT);
    const py = (p: number) => TOP + (1 - p) * (height - TOP - BOTTOM);
    ctx.save();
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = ctx.fillStyle = ink.soft;
    ctx.textAlign = "left";
    for (const roe of CURVES) {
      let last: [number, number] | null = null;
      ctx.beginPath();
      for (let i = 0; i <= 80; i++) {
        const x = xs.value(i / 80);
        const y = x > 0 ? roe / x : Infinity;
        if (y > ys.high || y < ys.low) continue;
        const spot: [number, number] = [px(i / 80), py(ys.place(y))];
        ctx[last ? "lineTo" : "moveTo"](...spot);
        last = spot;
      }
      ctx.stroke();
      if (last) ctx.fillText(`${roe}%`, last[0] + 4, last[1] + 3);
    }
    ctx.restore();
    ctx.fillStyle = ink.soft;
    ctx.textAlign = "right";
    for (const p of [0, 0.5, 1]) ctx.fillText(formatChartValue(UP, ys.value(p)), LEFT - 6, py(p) + 3);
    ctx.textAlign = "center";
    for (const p of [0, 0.5, 1]) ctx.fillText(formatChartValue(ACROSS, xs.value(p)), px(p), height - BOTTOM + 14);
    ctx.fillText("Own money stretched (assets / equity) →", px(0.5), height - 3);
    for (const d of dots) {
      const on = !chosen || chosen.has(d.company.symbol);
      ctx.beginPath();
      ctx.arc(px(d.x), py(d.y), d.r, 0, 2 * Math.PI);
      ctx.globalAlpha = on ? 0.6 : 0.2;
      ctx.fillStyle = ink.accent;
      ctx.fill();
      ctx.globalAlpha = 1;
      if ([open, hover?.company.symbol].includes(d.company.symbol)) { ctx.lineWidth = 2; ctx.strokeStyle = ink.text; ctx.stroke(); }
    }
    ctx.fillStyle = ink.text;
    ctx.textAlign = "center";
    const taken: [number, number, number][] = [];
    for (const d of dots) {
      if (taken.length >= 12 || (chosen && !chosen.has(d.company.symbol))) continue;
      const [x, y, half] = [px(d.x), py(d.y) - d.r - 4 < 10 ? py(d.y) + d.r + 12 : py(d.y) - d.r - 4, ctx.measureText(d.company.symbol).width / 2 + 3];
      if (taken.some(([a, b, h]) => Math.abs(a - x) < h + half && Math.abs(b - y) < 12)) continue;
      taken.push([x, y, half]);
      ctx.fillText(d.company.symbol, x, y);
    }
  }, [dots, xs, ys, chosen, open, hover]);
  const { ref, width, height } = useCanvas(draw);
  /** The smallest under the pointer, as it lies on top; a picked one before the others. */
  const under = ({ x, y }: { x: number; y: number }) => {
    const here = [...dots].reverse().filter((d) => Math.hypot(LEFT + d.x * (width - LEFT - RIGHT) - x, TOP + (1 - d.y) * (height - TOP - BOTTOM) - y) < d.r + 4);
    return (here.find((d) => chosen?.has(d.company.symbol)) ?? here[0])?.company ?? null;
  };
  const returns = figures(companies, RETURN);
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <p className="text-xs text-muted-foreground">{OWN.stretch.about}</p>
      <div className="relative min-h-0 flex-1">
        <canvas ref={ref} role="img" aria-label={`${dots.length} companies by return on assets and how far own money is stretched`} className="absolute inset-0 h-full w-full cursor-pointer"
          onPointerMove={(e) => { const s = spotOf(e); const company = under(s); setHover(company && { company, ...s }); }}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); onOpen(under({ x: e.clientX - box.left, y: e.clientY - box.top })?.symbol ?? null); }}
        />
        {hover && <Tip company={hover.company} columns={[UP, ACROSS, RETURN]} x={hover.x} y={hover.y} width={width} />}
      </div>
      <p className="text-[11px] text-muted-foreground">Up is the return on assets. Dashed lines are a return on equity of 5, 10, 15 and 20%.{returns.length > 0 && ` The middle one here earns ${formatChartValue(RETURN, median(returns))}.`}</p>
    </div>
  );
}
