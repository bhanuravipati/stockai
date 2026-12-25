import { NOW_SEGMENTS, SEGMENTS } from "./segments";
import type { Confidence, HealthReport, Item, RedFlag, Sentiment } from "./types";

/** Rules of thumb: 50 is an even balance of good and bad. */
export function sentimentOf(health: number): Exclude<Sentiment, "not_enough_data"> {
  if (health >= 75) return "very_bullish";
  if (health >= 58) return "bullish";
  if (health >= 43) return "neutral";
  if (health >= 26) return "bearish";
  return "very_bearish";
}

export type Score = Pick<HealthReport, "health" | "sentiment" | "confidence" | "cappedByRedFlag" | "nowScore" | "recordScore" | "segments">;

const MIN_COVERAGE = 0.5;
const MIN_NOW_SEGMENTS = 2;

/** Adds up the answers. The AI has no say here. */
export function scoreHealth(items: Item[], redFlags: RedFlag[]): Score {
  const exact = new Map<string, number>();
  const segments: Score["segments"] = SEGMENTS.map(({ id }) => {
    const mine = items.filter((i) => i.segment === id);
    const scores = mine.flatMap((i) => (i.score === null ? [] : [i.score as number]));
    const score = scores.length ? 50 + (25 * scores.reduce((s, n) => s + n, 0)) / scores.length : null;
    if (score !== null) exact.set(id, score);
    return {
      id,
      score: score === null ? null : Math.round(score),
      answered: scores.length,
      total: mine.filter((i) => !i.notApplicable).length,
      items: mine,
    };
  });

  const mean = (half?: "now" | "record") => {
    const used = SEGMENTS.filter((s) => (!half || s.half === half) && exact.has(s.id));
    const weight = used.reduce((s, seg) => s + seg.weight, 0);
    return weight ? Math.round(used.reduce((s, seg) => s + exact.get(seg.id)! * seg.weight, 0) / weight) : null;
  };

  const total = segments.reduce((s, seg) => s + seg.total, 0);
  const coverage = total ? segments.reduce((s, seg) => s + seg.answered, 0) / total : 0;
  const nowScored = NOW_SEGMENTS.filter((id) => exact.has(id)).length;
  const health = coverage >= MIN_COVERAGE && nowScored >= MIN_NOW_SEGMENTS ? mean() : null;

  let sentiment: Sentiment = health === null ? "not_enough_data" : sentimentOf(health);
  const cappedByRedFlag = redFlags.length > 0 && (sentiment === "bullish" || sentiment === "very_bullish");
  if (cappedByRedFlag) sentiment = "neutral";

  const values = [...exact.values()];
  const spread = values.length ? Math.max(...values) - Math.min(...values) : 0;
  const confidence: Confidence =
    health === null ? "low"
      : coverage >= 0.8 && spread <= 40 && exact.size === SEGMENTS.length ? "high"
        : coverage >= 0.65 ? "medium"
          : "low";

  return { health, sentiment, confidence, cappedByRedFlag, nowScore: mean("now"), recordScore: mean("record"), segments };
}
