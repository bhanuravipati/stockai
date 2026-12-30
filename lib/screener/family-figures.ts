/** What the industry strip shows, worked out over every screened company. Pure. */
import { PEER_COLUMNS, getPeerColumn, toChartValue, type PeerColumnDef } from "@/lib/peer-columns";
import type { PeerMetrics } from "@/lib/yfinance";
import { FAMILIES, SHARED } from "./families";

export interface FamilyFigures {
  /** Companies in it, and in each of its industries. */
  count: number;
  industries: Record<string, number>;
  /** Its middle company on each figure, in display units. */
  middle: Record<string, number>;
  /** Metrics hardly anyone here has, so a condition on one keeps everybody out. */
  silent: string[];
}
export interface FamilyWire { all: FamilyFigures; families: Record<string, FamilyFigures> }

type Row = PeerMetrics & { industry?: string };
/** Below this part of the companies a metric counts as not there. */
const HARDLY = 0.1;
const KEYS = [...new Set([...SHARED, ...FAMILIES.flatMap((f) => f.watch)])].map((k) => getPeerColumn(k)!);

function figuresOf(rows: Row[], keys: PeerColumnDef[]): FamilyFigures {
  const industries: Record<string, number> = {};
  for (const r of rows) if (r.industry) industries[r.industry] = (industries[r.industry] ?? 0) + 1;
  const valuesOf = (c: PeerColumnDef) => rows.flatMap((r) => toChartValue(c, r[c.key] as number | undefined) ?? []);
  const middle: Record<string, number> = {};
  for (const c of keys) {
    const values = valuesOf(c).sort((a, b) => a - b);
    // The middle of a handful says little about the rest.
    if (values.length >= rows.length / 2 && values.length) middle[c.key] = Number(values[values.length >> 1].toPrecision(6));
  }
  return { count: rows.length, industries, middle, silent: PEER_COLUMNS.filter((c) => valuesOf(c).length < rows.length * HARDLY).map((c) => c.key as string) };
}

export function familyFigures(rows: Row[]): FamilyWire {
  return {
    all: figuresOf(rows, KEYS),
    families: Object.fromEntries(FAMILIES.map((f) => [f.key, figuresOf(rows.filter((r) => f.industries.includes(r.industry ?? "")), KEYS)])),
  };
}
