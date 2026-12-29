import type { ExclusionReason } from "@/lib/picks/finalists";
import type { PartId } from "@/lib/picks/types";
import type { PickState } from "@/lib/picks/url";
import { getPeerColumn, type PeerColumnDef } from "@/lib/peer-columns";
import type { Ownership } from "@/lib/yfinance";

export interface FunnelResponse {
  matches: import("@/lib/picks/types").RankedRow[];
  universeSize: number;
  industryCounts: Record<string, number>;
  dataAsOf: string | null;
  /** How many companies have a report; null when the screen does not use our research. */
  researched?: number | null;
}

export interface OwnershipResponse {
  ownership: Record<string, Ownership | null>;
}

export const EXCLUSION_LABELS: Record<ExclusionReason, string> = {
  too_little_data: "Too little data",
  made_a_loss: "Made a loss",
  below_average: "Below average",
  not_top_three: "Not top 3",
  over_the_limit: "Over 10-company limit",
};

export const PART_LABELS: Record<PartId, string> = {
  quality: "Quality",
  growth: "Growth",
  value: "Value",
  safety: "Safety",
};

export const HOLD_OPTIONS: { value: PickState["hold"]; label: string }[] = [
  { value: "short", label: "Under 1 year" },
  { value: "medium", label: "1 to 5 years" },
  { value: "long", label: "Over 5 years" },
];

export const RISK_OPTIONS: { value: PickState["risk"]; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

export const MAX_INSTRUCTIONS_LENGTH = 500;
export const OWNERSHIP_SYMBOL_LIMIT = 30;

export function peerColumn(key: string): PeerColumnDef {
  const col = getPeerColumn(key);
  if (!col) throw new Error(`Missing peer column: ${key}`);
  return col;
}

export function formatScore(score: number | null): string {
  return score === null ? "—" : String(Math.round(score));
}

export function formatSnapshotDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
