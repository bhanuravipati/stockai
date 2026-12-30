"use client";

import { formatChartValue, formatPeerValue, PEER_COLUMN_GROUPS, PEER_COLUMNS, type PeerColumnDef } from "@/lib/peer-columns";
import type { YearFigures } from "@/lib/company-history";
import { formatCr } from "@/lib/format";
import type { Explored } from "@/lib/screener/explore";
import { cn } from "@/lib/utils";
import type { Tint } from "./shared";

/** A plain select: with 200 metrics in groups, typing the first letters finds one, on every device. */
export function MetricSelect({ label, value, onChange, className }: { label: string; value: string; onChange: (key: string) => void; className?: string }) {
  return (
    <label className={cn("flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground", className)}>
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 min-w-0 max-w-44 rounded-md border border-input bg-background px-1.5 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {PEER_COLUMN_GROUPS.map((group) => (
          <optgroup key={group} label={group}>
            {PEER_COLUMNS.filter((c) => c.group === group).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

export function TintLegend({ tint, column }: { tint: Tint; column: PeerColumnDef }) {
  return (
    <div className="flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
      <span>{column.label}</span>
      <span>{formatChartValue(column, tint.low)}</span>
      <span className="relative h-2 w-24 rounded-full" style={{ background: `linear-gradient(to right, ${tint.stops.join(",")})` }}>
        {tint.low < 0 && <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 text-[10px]">0</span>}
      </span>
      <span>{formatChartValue(column, tint.high)}</span>
    </div>
  );
}

/** Beside the pointer, and turned to the other side near the edge. */
export function Tip({ company, columns, figures, when, x, y, width }: {
  company: Explored; columns: PeerColumnDef[];
  /** A past year's figures in place of today's metrics; null when it had not reported. */
  figures?: YearFigures | null; when?: string; x: number; y: number; width: number }) {
  const left = x > width / 2;
  return (
    <div
      className="pointer-events-none absolute z-20 w-max max-w-60 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg"
      style={{ top: y, left: x, transform: `translate(${left ? "calc(-100% - 14px)" : "14px"}, -50%)` }}
    >
      <p className="font-medium">{company.name}</p>
      <p className="mb-1 text-muted-foreground">{company.industry}</p>
      {figures === null && <p>No figures for {when}</p>}
      <dl className="grid grid-cols-[auto_auto] gap-x-4">
        {figures && ([["Sales", 1], ["Profit", 2], ["Debt", 3], ["Market value", 5]] as const).map(([name, i]) => (
          <div key={name} className="contents">
            <dt className="text-muted-foreground">{name}, {when}</dt>
            <dd className="text-right tabular-nums">{figures[i] === null ? "—" : formatCr(figures[i])}</dd>
          </div>
        ))}
        {figures === undefined && [...new Set(columns)].map((c) => (
          <div key={c.key} className="contents">
            <dt className="text-muted-foreground">{c.label}</dt>
            <dd className="text-right tabular-nums">{formatPeerValue(c, company[c.key] as number | undefined)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
