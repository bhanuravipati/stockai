"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowUpRightIcon, PinIcon, PinOffIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { gainLossText } from "@/lib/colors";
import { formatPeerValue, getPeerColumn } from "@/lib/peer-columns";
import type { Explored } from "@/lib/screener/explore";
import type { Side } from "@/lib/screener/families";
import { standing } from "@/lib/screener/shapes";
import { cn } from "@/lib/utils";
import { PanelBooks } from "./book-years";
import { figure, figures } from "./shared";

/** More than three shapes on one another cannot be told apart. */
export const MOST_PINS = 3;
/** What the table under the shape always starts with. */
export const PANEL_KEYS = ["price", "changePercent", "marketCap", "peRatio", "return1y", "bookValueGrowth3y"];
const INKS = ["var(--chart-1)", "var(--chart-3)", "var(--chart-7)"];
const R = 74;
const CORNERS = 6;
const point = (i: number, r: number) => { const a = (i / CORNERS) * 2 * Math.PI - Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r] as const; };
const ring = (r: number) => Array.from({ length: CORNERS },(_, i) => point(i, r).join(",")).join(" ");

/** A company's place among those on the screen: the further out, the more of them it beats. */
function Radar({ people, among, against, sides }: { people: Explored[]; among: Explored[]; against: string; sides: Side[] }) {
  const all = useMemo(() => sides.map((s) => figures(among, getPeerColumn(s.key)!)), [among, sides]);
  const shapes = people.map((c) => sides.map((s, i) => { const v = figure(c, getPeerColumn(s.key)!); return v === null ? null : standing(v, all[i], s.lower); }));
  return (
    <figure>
      <svg viewBox="-128 -96 256 192" className="mx-auto w-full max-w-80" role="img" aria-label={people.map((c, n) => `${c.name}: ${sides.map((s, i) => `${s.name} ${shapes[n][i] === null ? "unknown" : `better than ${Math.round(shapes[n][i]! * 100)}%`}`).join(", ")}`).join(". ")}>
        {[0.25, 0.5, 0.75, 1].map((r) => <polygon key={r} points={ring(R * r)} fill="none" stroke="var(--border)" />)}
        {sides.map((s, i) => {
          const [x, y] = point(i, R + 9);
          return <text key={s.key} x={x} y={y + 3} fontSize="9" fill="var(--muted-foreground)" textAnchor={Math.abs(x) < 5 ? "middle" : x > 0 ? "start" : "end"}>{s.name}</text>;
        })}
        {shapes.map((shape, n) => (
          <g key={people[n].symbol}>
            <polygon points={shape.map((v, i) => point(i, R * (v ?? 0)).join(",")).join(" ")} fill={INKS[n]} fillOpacity={0.16} stroke={INKS[n]} strokeWidth={2} strokeLinejoin="round" />
            {shape.map((v, i) => { const [x, y] = point(i, R * (v ?? 0)); return v === null ? null : <circle key={i} cx={x} cy={y} r={2.6} fill={INKS[n]} />; })}
          </g>
        ))}
      </svg>
      <figcaption className="text-center text-[11px] text-muted-foreground">Further out beats more of {against}. No dot means no figure.</figcaption>
    </figure>
  );
}

export function CompanyPanel({ company, canClose, pins, among, against, sides, keys, onOpen, onPins }: {
  company: Explored | null;
  /** False for the one shown until a company is picked. */
  canClose: boolean;
  /** Those kept for a face-off. */
  pins: Explored[];
  /** Whom the shape measures them against, and what to call these. */
  among: Explored[];
  against: string;
  sides: Side[];
  /** The figures in the table. */
  keys: string[];
  onOpen: (symbol: string | null) => void;
  onPins: (symbols: string[]) => void;
}) {
  const symbols = pins.map((p) => p.symbol);
  const pinned = !!company && symbols.includes(company.symbol);
  const people = [...pins, ...(company && !pinned && pins.length < MOST_PINS ? [company] : [])];
  if (!people.length) {
    return (
      <div className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Pick a company</p>
        <p className="mt-1">Click any bubble, tile or bar to see where it stands. Pin up to {MOST_PINS} for a face-off.</p>
      </div>
    );
  }
  const rows = keys.map((k) => getPeerColumn(k)!);
  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <ul className="space-y-1.5">
        {people.map((c, n) => (
          <li key={c.symbol} className="flex items-start gap-2">
            <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: INKS[n] }} aria-hidden />
            <div className="min-w-0 flex-1">
              <Link href={`/company/${c.symbol}`} className="block truncate text-sm font-medium hover:underline">{c.name}<ArrowUpRightIcon className="ml-0.5 inline size-3" /></Link>
              <p className="truncate text-xs text-muted-foreground">{c.industry}</p>
            </div>
            <Button size="icon" variant="ghost" className="size-7" disabled={!symbols.includes(c.symbol) && pins.length >= MOST_PINS} aria-label={symbols.includes(c.symbol) ? `Unpin ${c.name}` : `Pin ${c.name} for a face-off`} onClick={() => onPins(symbols.includes(c.symbol) ? symbols.filter((s) => s !== c.symbol) : [...symbols, c.symbol])}>
              {symbols.includes(c.symbol) ? <PinOffIcon className="size-3.5" /> : <PinIcon className="size-3.5" />}
            </Button>
            {canClose && c.symbol === company?.symbol && <Button size="icon" variant="ghost" className="size-7" aria-label="Close" onClick={() => onOpen(null)}><XIcon className="size-3.5" /></Button>}
          </li>
        ))}
      </ul>
      {company && !pinned && pins.length >= MOST_PINS && <p className="text-xs text-muted-foreground">Unpin one to compare {company.name}.</p>}
      <Radar people={people} among={among} against={against} sides={sides} />
      <table className="w-full text-xs">
        {people.length > 1 && <thead className="sr-only"><tr><th>Metric</th>{people.map((c) => <th key={c.symbol}>{c.name}</th>)}</tr></thead>}
        <tbody>
          {rows.map((col) => (
            <tr key={col.key} className="border-t border-border/60">
              <th scope="row" className="py-1 text-left font-normal text-muted-foreground">{col.label}</th>
              {people.map((c) => <td key={c.symbol} className={cn("py-1 pl-2 text-right tabular-nums", col.key === "changePercent" && gainLossText(c.changePercent))}>{formatPeerValue(col, c[col.key] as number | undefined)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <PanelBooks people={people} />
    </div>
  );
}
