/** How health checks are worded and grouped on the page. */
import type { SegmentId } from "./segments";
import type { Confidence, HealthReport, Sentiment } from "./types";

export type Tone = "good" | "mid" | "bad" | "none";

export const SENTIMENT_LABEL: Record<Sentiment, string> = {
  very_bullish: "Very bullish",
  bullish: "Bullish",
  neutral: "Neutral",
  bearish: "Bearish",
  very_bearish: "Very bearish",
  not_enough_data: "Not enough data",
};
export const SENTIMENT_ORDER: Sentiment[] = ["very_bullish", "bullish", "neutral", "bearish", "very_bearish", "not_enough_data"];
export const CONFIDENCE_LABEL: Record<Confidence, string> = { high: "High confidence", medium: "Medium confidence", low: "Low confidence" };

export const toneOfSentiment = (s: Sentiment): Tone =>
  s === "very_bullish" || s === "bullish" ? "good" : s === "neutral" ? "mid" : s === "not_enough_data" ? "none" : "bad";

/** The same cut-offs as the sentiment itself. */
export const toneOfHealth = (score: number | null): Tone => (score === null ? "none" : score >= 58 ? "good" : score >= 43 ? "mid" : "bad");
export const toneOfPoints = (score: number | null): Tone => (score === null ? "none" : score > 0 ? "good" : score < 0 ? "bad" : "mid");

export const POINTS_LABEL: Record<string, string> = { "2": "Clearly good", "1": "Good", "0": "Mixed", "-1": "Poor", "-2": "Clearly bad" };

export interface CompanyRow {
  symbol: string;
  name: string | null;
  sector: string | null;
  check: {
    createdAt: string;
    recent: boolean;
    health: number | null;
    sentiment: Sentiment;
    confidence: Confidence;
    nowScore: number | null;
    recordScore: number | null;
    headline: string | null;
    redFlags: number;
    segments: { id: SegmentId; score: number | null }[];
    againstNifty: { years: number; stock: number; nifty: number }[];
  } | null;
}

export function summarise(rows: CompanyRow[]) {
  const checked = rows.flatMap((r) => (r.check ? [{ ...r, check: r.check }] : []));
  const scored = checked.filter((r) => r.check.health !== null);
  const bySector = new Map<string, number>();
  for (const r of rows) if (r.sector) bySector.set(r.sector, (bySector.get(r.sector) ?? 0) + 1);
  const [sector, inSector] = [...bySector].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  return {
    checked: checked.length,
    average: scored.length ? Math.round(scored.reduce((s, r) => s + r.check.health!, 0) / scored.length) : null,
    counts: SENTIMENT_ORDER.map((sentiment) => ({ sentiment, count: checked.filter((r) => r.check.sentiment === sentiment).length })).filter((c) => c.count),
    /** Only worth saying when companies really are bunched together. */
    concentration: sector && inSector >= 2 && inSector / rows.length >= 0.4 ? { sector, count: inSector } : null,
    attention: checked.filter((r) => r.check.redFlags > 0 || toneOfSentiment(r.check.sentiment) === "bad"),
  };
}

/** One sentence on the gap between where the company has been and where it is now. */
export function halvesInWords({ nowScore: now, recordScore: record }: Pick<HealthReport, "nowScore" | "recordScore">): string {
  if (now === null || record === null) return "There is not enough to compare the present with the record.";
  if (now - record >= 15) return "Things look better now than the past figures suggest.";
  if (record - now >= 15) return "The past figures look better than what is going on now.";
  return "What is going on now is in line with the past figures.";
}

/** Names for the evidence ids a written point rests on. */
export function evidenceLabels(report: HealthReport): Map<string, string> {
  const labels = new Map<string, string>();
  for (const s of report.segments) for (const i of s.items) labels.set(i.id, i.label);
  for (const e of report.events) labels.set(e.id, e.date ? `event of ${dayMonth(e.date)}` : "recent event");
  report.redFlags.forEach((_, i) => labels.set(`flag_${i + 1}`, "serious problem"));
  return labels;
}

export const dayMonth = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const percent = (fraction: number | null, signed = false) =>
  fraction === null ? "–" : `${signed && fraction > 0 ? "+" : ""}${(fraction * 100).toFixed(1)}%`;
