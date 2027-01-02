/**
 * What the explorer needs from a screen: its conditions one by one, and what each of them takes away.
 * Pure and client-safe, so a slider is answered in the browser.
 */
import { evaluateRow } from "./evaluator";
import type { CompareOp, ScreenNode } from "./parser";
import { getPeerColumn, toChartValue, type PeerColumnDef } from "@/lib/peer-columns";
import type { PeerMetrics } from "@/lib/yfinance";

/** A company as the explorer holds it: its name, where it belongs, and the asked figures as saved. */
export type Explored = PeerMetrics & { sector: string; industry: string };

export interface Slider {
  column: PeerColumnDef;
  op: CompareOp;
  /** In display units, as written in the query. */
  value: number;
  /** Where the number stands in the query. */
  start: number;
  end: number;
}
export interface Condition { text: string; node: ScreenNode; slider: Slider | null }

const TURNED: Partial<Record<CompareOp, CompareOp>> = { ">": "<", "<": ">", ">=": "<=", "<=": ">=" };
const numberOf = (n: ScreenNode): number | null => (n.kind === "number" ? n.value : n.kind === "neg" && n.operand.kind === "number" ? -n.operand.value : null);

function sliderOf(node: ScreenNode): Slider | null {
  if (node.kind !== "comparison" || !TURNED[node.op]) return null;
  const { left, right, op } = node;
  const [metric, number, way] = left.kind === "metric" ? [left, right, op] : [right, left, TURNED[op]!];
  const value = numberOf(number);
  return metric.kind !== "metric" || value === null ? null : { column: metric.column, op: way, value, start: number.start, end: number.end };
}

/** The parts joined by AND, in the order written. The sector is not one of them: it chooses who is screened. */
export function conditionsOf(ast: ScreenNode, query: string): Condition[] {
  if (ast.kind === "logical" && ast.op === "and") return [...conditionsOf(ast.left, query), ...conditionsOf(ast.right, query)];
  return ast.kind === "sectorEq" ? [] : [{ text: query.slice(ast.start, ast.end).trim(), node: ast, slider: sliderOf(ast) }];
}

/** The query with one number changed. */
export function withValue(query: string, slider: Pick<Slider, "start" | "end">, value: number): string {
  return query.slice(0, slider.start) + String(value) + query.slice(slider.end);
}

export interface Step { text: string; left: number; onlyThis: number }

/** How many are left after each condition, and how many each one keeps out alone. */
export function funnel(rows: PeerMetrics[], conditions: Condition[]): Step[] {
  const steps = conditions.map((c) => ({ text: c.text, left: 0, onlyThis: 0 }));
  for (const row of rows) {
    const failed = conditions.flatMap((c, i) => (evaluateRow(c.node, row) ? [] : [i]));
    const first = failed[0] ?? conditions.length;
    for (let i = 0; i < first; i++) steps[i].left++;
    if (failed.length === 1) steps[failed[0]].onlyThis++;
  }
  return steps;
}

/* ---- What is picked in the charts ---- */

/** Ranges in display units, and industries. A company must be inside all of them. */
export interface Picked { ranges: Record<string, [number, number]>; industries: string[] }
export const NOTHING_PICKED: Picked = { ranges: {}, industries: [] };
export const isPicked = (p: Picked) => p.industries.length > 0 || Object.keys(p.ranges).length > 0;

/** A company without one of the figures is outside. */
export function isInside(company: Explored, { ranges, industries }: Picked): boolean {
  if (industries.length && !industries.includes(company.industry)) return false;
  return Object.entries(ranges).every(([key, [low, high]]) => { const column = getPeerColumn(key)!; const v = toChartValue(column, company[column.key] as number | undefined); return v !== null && v >= low && v <= high; });
}
/**
 * What is picked after a box was drawn: inside what was picked before, or, when nobody of those is in it, the box alone.
 * Null when the box holds nobody, as picking no one would leave every chart empty.
 */
export function afterBox(companies: Explored[], picked: Picked, box: Picked["ranges"]): Picked | null {
  const choices: Picked[] = [{ ...picked, ranges: { ...picked.ranges, ...box } }, { ranges: box, industries: [] }];
  return choices.find((p) => companies.some((c) => isInside(c, p))) ?? null;
}

/** `peRatio:5~20,roce:15~40;Steel|Copper`, for the page's address. */
export function writePicked({ ranges, industries }: Picked): string {
  const parts = Object.entries(ranges).map(([key, [a, b]]) => `${key}:${Number(a.toPrecision(5))}~${Number(b.toPrecision(5))}`);
  return parts.length || industries.length ? `${parts.join(",")};${industries.join("|")}` : "";
}
export function readPicked(text: string | null): Picked {
  if (!text) return NOTHING_PICKED;
  const at = text.indexOf(";");
  const [first, second] = at < 0 ? [text, ""] : [text.slice(0, at), text.slice(at + 1)];
  const ranges: Picked["ranges"] = {};
  for (const part of first.split(",")) {
    const found = /^(\w+):(-?[\d.e+-]+)~(-?[\d.e+-]+)$/.exec(part);
    const [low, high] = [Number(found?.[2]), Number(found?.[3])];
    if (found && getPeerColumn(found[1]) && Number.isFinite(low) && Number.isFinite(high)) ranges[found[1]] = [Math.min(low, high), Math.max(low, high)];
  }
  return { ranges, industries: second.split("|").filter(Boolean) };
}

/* ---- The answer of /api/companies/screen/explore: a table, as names repeated 2,000 times would be most of it ---- */

export interface ExploreWire {
  keys: string[];
  sectors: string[];
  industries: string[];
  /** symbol, name, sector, industry, then a value for each key. */
  rows: (string | number | null)[][];
  pricesAsOf: string | null;
}

export function pack(rows: (PeerMetrics & { sector?: string; industry?: string })[], keys: string[]): Pick<ExploreWire, "keys" | "sectors" | "industries" | "rows"> {
  const list = () => { const at = new Map<string, number>(); return { at, of: (v = "Other") => at.get(v) ?? (at.set(v, at.size), at.size - 1) }; };
  const [sectors, industries] = [list(), list()];
  const values = rows.map((r) => [
    r.symbol, r.name, sectors.of(r.sector), industries.of(r.industry),
    ...keys.map((k) => { const v = r[k as keyof PeerMetrics]; return typeof v === "number" && Number.isFinite(v) ? Number(v.toPrecision(9)) : null; }),
  ]);
  return { keys, sectors: [...sectors.at.keys()], industries: [...industries.at.keys()], rows: values };
}

export const unpack = ({ keys, sectors, industries, rows }: Pick<ExploreWire, "keys" | "sectors" | "industries" | "rows">): Explored[] =>
  rows.map(([symbol, name, sector, industry, ...values]) => {
    const company = { symbol, name, sector: sectors[sector as number], industry: industries[industry as number] } as Explored;
    keys.forEach((key, i) => { if (values[i] !== null) (company as unknown as Record<string, unknown>)[key] = values[i]; });
    return company;
  });
