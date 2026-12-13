import { BY_CODE, PILLARS } from "./questions";
import type { Answer, Confidence, PillarResult, Question, RedFlag, ScoreResult, Source, Verdict } from "./types";

function verdictFor(score: number): Verdict {
  if (score >= 50) return "STRONG_BULLISH";
  if (score >= 15) return "BULLISH";
  if (score >= -14) return "NEUTRAL";
  if (score >= -49) return "BEARISH";
  return "STRONG_BEARISH";
}

const LEVELS: Confidence[] = ["LOW", "MEDIUM", "HIGH"];

function confidenceFor(coverage: number, pillarScores: number[], questions: Question[], mostlyTrimmed: boolean): Confidence {
  if (questions.every((q) => BY_CODE.has(q.id))) return "LOW";
  const spread = pillarScores.length ? Math.max(...pillarScores) - Math.min(...pillarScores) : 0;
  const level = coverage >= 0.8 && spread <= 80 ? 2 : coverage >= 0.65 ? 1 : 0;
  // Reasons the checker had to cut down are thinner evidence, so many of them lower the confidence a step.
  return LEVELS[Math.max(0, level - (mostlyTrimmed ? 1 : 0))];
}

export function scoreReport(input: {
  questions: Question[];
  answers: Answer[];
  redFlags: RedFlag[];
  sources: Source[];
  /** Questions whose reason the checker cut down to what the cited pages support. */
  trimmed?: string[];
}): ScoreResult {
  const known = new Set(input.sources.map((s) => s.id));
  const validIds = (ids: string[]) => ids.filter((id) => known.has(id));

  // One answer per question asked; anything without a real source is unanswered.
  const answers: Answer[] = input.questions.map((q) => {
    const given = input.answers.find((a) => a.questionId === q.id);
    const sourceIds = validIds(given?.sourceIds ?? []);
    return {
      questionId: q.id,
      score: sourceIds.length ? (given?.score ?? null) : null,
      reason: given?.reason ?? "",
      sourceIds,
      ...(given?.notApplicable && given.score === null ? { notApplicable: true as const } : {}),
    };
  });
  // Questions that cannot apply to this company are not missing evidence, so they leave the count.
  const applicable = answers.filter((a) => !a.notApplicable);
  const redFlags = input.redFlags
    .map((f) => ({ ...f, sourceIds: validIds(f.sourceIds) }))
    .filter((f) => f.sourceIds.length > 0);

  const pillarOf = new Map(input.questions.map((q) => [q.id, q.pillar]));
  const pillars: PillarResult[] = PILLARS.map((p) => {
    const mine = applicable.filter((a) => pillarOf.get(a.questionId) === p.id);
    const scores = mine.flatMap((a) => (a.score === null ? [] : [a.score as number]));
    return {
      id: p.id,
      score: scores.length ? Math.round((scores.reduce((s, n) => s + n, 0) / scores.length) * 50) : null,
      answered: scores.length,
      total: mine.length,
    };
  }).filter((p) => input.questions.some((q) => q.pillar === p.id)); // an area stays when it was asked, even if nothing applied

  const answered = answers.filter((a) => a.score !== null);
  const coverage = applicable.length ? answered.length / applicable.length : 0;
  const weightOf = (id: string) => PILLARS.find((p) => p.id === id)!.weight;

  const scored = pillars.filter((p) => p.score !== null);
  const totalWeight = scored.reduce((s, p) => s + weightOf(p.id), 0);
  const enough = coverage >= 0.5 && totalWeight > 0;
  const score = enough
    ? Math.round(scored.reduce((s, p) => s + p.score! * weightOf(p.id), 0) / totalWeight)
    : null;

  let verdict: Verdict = score === null ? "NOT_ENOUGH_DATA" : verdictFor(score);
  const cappedByRedFlag = redFlags.length > 0 && (verdict === "BULLISH" || verdict === "STRONG_BULLISH");
  if (cappedByRedFlag) verdict = "NEUTRAL";

  // Only AI answers can be trimmed by the checker; figures are worked out by code.
  const researched = answered.filter((a) => !BY_CODE.has(a.questionId));
  const trimmed = new Set(input.trimmed ?? []);
  const mostlyTrimmed = researched.filter((a) => trimmed.has(a.questionId)).length * 3 > researched.length;

  const impact = (a: Answer) => Math.abs(a.score!) * weightOf(pillarOf.get(a.questionId)!);
  const top = (sign: 1 | -1) =>
    answered
      .filter((a) => Math.sign(a.score!) === sign)
      .sort((a, b) => impact(b) - impact(a))
      .slice(0, 3);

  return {
    verdict,
    score,
    confidence: confidenceFor(coverage, scored.map((p) => p.score!), input.questions, mostlyTrimmed),
    coverage,
    cappedByRedFlag,
    pillars,
    topFor: top(1),
    topAgainst: top(-1),
    answers,
    redFlags,
  };
}
