import { trustedPb } from "@/lib/money";
import { isFinancial } from "@/lib/portfolio/figures";
import type { PeerFetchResult } from "@/lib/yfinance";
import type { PartId, RankedRow } from "./types";

const MIN_INDUSTRY_PEERS = 5;

const PART_WEIGHTS: Record<PartId, number> = {
  quality: 35,
  growth: 25,
  value: 25,
  safety: 15,
};

type FigureId =
  | "roe"
  | "operatingMargin"
  | "roa"
  | "revenueGrowth"
  | "earningsGrowth"
  | "peRatio"
  | "priceToBook"
  | "debtToEquity"
  | "fcfYield";

interface FigureSpec {
  id: FigureId;
  lowerIsBetter?: boolean;
  read: (c: PeerFetchResult) => number | null;
}

const finite = (v: number | undefined): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

const positive = (v: number | undefined): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;

const FIGURES: FigureSpec[] = [
  { id: "roe", read: (c) => finite(c.roe) },
  { id: "operatingMargin", read: (c) => finite(c.operatingMargin) },
  { id: "roa", read: (c) => finite(c.roa) },
  { id: "revenueGrowth", read: (c) => finite(c.revenueGrowth) },
  { id: "earningsGrowth", read: (c) => finite(c.earningsGrowth) },
  { id: "peRatio", lowerIsBetter: true, read: (c) => positive(c.peRatio) },
  { id: "priceToBook", lowerIsBetter: true, read: (c) => positive(trustedPb(c)) },
  // Below zero means the company owes more than it owns, which is not low debt.
  { id: "debtToEquity", lowerIsBetter: true, read: (c) => ((c.debtToEquity ?? 0) < 0 ? null : finite(c.debtToEquity)) },
  {
    id: "fcfYield",
    read: (c) => {
      const fcf = finite(c.freeCashFlow);
      const mcap = positive(c.marketCap);
      return fcf !== null && mcap !== null ? fcf / mcap : null;
    },
  },
];

const STANDARD_PARTS: Record<PartId, FigureId[]> = {
  quality: ["roe", "operatingMargin"],
  growth: ["revenueGrowth", "earningsGrowth"],
  value: ["peRatio", "priceToBook"],
  safety: ["debtToEquity", "fcfYield"],
};

const FINANCIAL_PARTS: Record<PartId, FigureId[]> = {
  quality: ["roe", "roa"],
  growth: ["revenueGrowth", "earningsGrowth"],
  value: ["peRatio", "priceToBook"],
  safety: [],
};

const PART_IDS: PartId[] = ["quality", "growth", "value", "safety"];

function addToBucket(
  buckets: Map<string, number[]>,
  key: string,
  value: number
): void {
  const list = buckets.get(key);
  if (list) {
    list.push(value);
  } else {
    buckets.set(key, [value]);
  }
}

/** Points in [0, 100] comparing `mine` against all other values in sorted `pool`. */
function percentilePoints(
  mine: number,
  sortedPool: number[],
  lowerIsBetter: boolean
): number {
  const n = sortedPool.length;
  // First index with value >= mine
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sortedPool[mid] < mine) lo = mid + 1;
    else hi = mid;
  }
  const lessCount = lo;

  // First index with value > mine
  hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sortedPool[mid] <= mine) lo = mid + 1;
    else hi = mid;
  }
  const greaterCount = n - lo;
  const tiedOthers = n - lessCount - greaterCount - 1;
  const beaten = lowerIsBetter ? greaterCount : lessCount;
  const others = n - 1;
  return ((beaten + 0.5 * tiedOthers) / others) * 100;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

export function rankUniverse(rows: PeerFetchResult[], weights: Record<PartId, number> = PART_WEIGHTS): RankedRow[] {
  const byIndustry = new Map<FigureId, Map<string, number[]>>();
  const bySector = new Map<FigureId, Map<string, number[]>>();
  const valuesByRow: Record<FigureId, number | null>[] = new Array(rows.length);

  for (const spec of FIGURES) {
    byIndustry.set(spec.id, new Map());
    bySector.set(spec.id, new Map());
  }

  for (let i = 0; i < rows.length; i++) {
    const company = rows[i];
    const rowValues = {} as Record<FigureId, number | null>;
    for (const spec of FIGURES) {
      const value = spec.read(company);
      rowValues[spec.id] = value;
      if (value !== null) {
        if (company.industry) {
          addToBucket(byIndustry.get(spec.id)!, company.industry, value);
        }
        if (company.sector) {
          addToBucket(bySector.get(spec.id)!, company.sector, value);
        }
      }
    }
    valuesByRow[i] = rowValues;
  }

  for (const map of byIndustry.values()) {
    for (const list of map.values()) list.sort((a, b) => a - b);
  }
  for (const map of bySector.values()) {
    for (const list of map.values()) list.sort((a, b) => a - b);
  }

  const lowerIsBetterById = new Map<FigureId, boolean>(
    FIGURES.map((f) => [f.id, Boolean(f.lowerIsBetter)])
  );

  return rows.map((company, i) => {
    const financial = isFinancial(company.sector);
    const partDefs = financial ? FINANCIAL_PARTS : STANDARD_PARTS;
    const rowValues = valuesByRow[i];

    let known = 0;
    let usesSector = false;
    const parts: Record<PartId, number | null> = {
      quality: null,
      growth: null,
      value: null,
      safety: null,
    };

    for (const partId of PART_IDS) {
      const figurePoints: number[] = [];
      for (const figId of partDefs[partId]) {
        const mine = rowValues[figId];
        if (mine === null) continue;
        known += 1;

        const indPool = company.industry
          ? byIndustry.get(figId)!.get(company.industry)
          : undefined;
        let pool: number[] | undefined;

        if (indPool && indPool.length >= MIN_INDUSTRY_PEERS) {
          pool = indPool;
        } else if (company.sector) {
          const secPool = bySector.get(figId)!.get(company.sector);
          if (secPool && secPool.length > 1) {
            pool = secPool;
            usesSector = true;
          }
        }

        if (pool) {
          figurePoints.push(
            percentilePoints(mine, pool, lowerIsBetterById.get(figId)!)
          );
        }
      }
      parts[partId] = mean(figurePoints);
    }

    let weightedSum = 0;
    let totalWeight = 0;
    for (const partId of PART_IDS) {
      const value = parts[partId];
      if (value !== null) {
        weightedSum += value * weights[partId];
        totalWeight += weights[partId];
      }
    }

    return {
      company,
      score: totalWeight > 0 ? weightedSum / totalWeight : null,
      parts,
      known,
      financial,
      usesSector,
    };
  });
}
