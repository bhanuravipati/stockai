/** What the sentiment screens draw. No React here, so it can be tested. */
import { formatINR } from "@/lib/format";
import { median, type NumbersInput } from "./numbers";
import { PACKS, PILLARS, QUESTIONS } from "./questions";
import type { Answer, AnswerScore, PillarId, PillarResult, Question, Report, Verdict } from "./types";

export const VERDICT_LABEL: Record<Verdict, string> = {
  STRONG_BULLISH: "Strong bullish",
  BULLISH: "Bullish",
  NEUTRAL: "Neutral",
  BEARISH: "Bearish",
  STRONG_BEARISH: "Strong bearish",
  NOT_ENOUGH_DATA: "Not enough data",
};

export const VERDICT_SIGN: Record<Verdict, number> = {
  STRONG_BULLISH: 1,
  BULLISH: 1,
  NEUTRAL: 0,
  BEARISH: -1,
  STRONG_BEARISH: -1,
  NOT_ENOUGH_DATA: 0,
};

export const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export const DISCLAIMER = "Research information, not investment advice. The accuracy of these verdicts has not been proven.";

/** The questions this report asked; reports saved before company packs used the core list. */
export const questionsFor = (report: Report): Question[] => report.questions ?? QUESTIONS;

// Reports saved before valuation became its own area were scored with these.
const OLD_WEIGHTS: Partial<Record<PillarId, number>> = { macro: 20, edge: 30, execution: 30, reality: 20 };
const isOld = (pillars: PillarResult[]) => !pillars.some((p) => p.id === "valuation");

/** The weight an area had when this report was scored. */
export const weightOf = (pillars: PillarResult[], id: PillarId): number =>
  (isOld(pillars) ? OLD_WEIGHTS[id] : undefined) ?? PILLARS.find((p) => p.id === id)!.weight;

/** An area's name as this report knew it. */
export const areaLabel = (pillars: PillarResult[], id: PillarId): string =>
  isOld(pillars) && id === "reality" ? "Valuation and financials" : PILLARS.find((p) => p.id === id)!.label;

/** How many points of the total score each scored area added or took away. */
export function contributions(pillars: PillarResult[]): { id: PillarId; points: number }[] {
  const scored = pillars.filter((p) => p.score !== null);
  const weight = (id: PillarId) => weightOf(pillars, id);
  const total = scored.reduce((sum, p) => sum + weight(p.id), 0);
  return scored.map((p) => ({ id: p.id, points: Math.round((p.score! * weight(p.id)) / total) }));
}

/** Where a score from -100 to +100 falls along the bar, in percent. */
export const scalePosition = (score: number) => (Math.min(100, Math.max(-100, score)) + 100) / 2;

export interface FigureRow {
  id: string;
  label: string;
  value: string;
  against: string | null;
  score: AnswerScore | null;
}

const percent = (n: number | undefined) => (n == null ? "—" : `${(n * 100).toFixed(1)}%`);

const FIGURES: [string, string, (n: NumbersInput) => [string, string | null]][] = [
  [
    "valuation",
    "Price to earnings",
    (n) => {
      const peers = n.peerPeRatios.filter((p) => p > 0);
      return [
        n.peRatio && n.peRatio > 0 ? n.peRatio.toFixed(1) : "—",
        peers.length >= 2 ? `similar companies ${median(peers).toFixed(1)}` : null,
      ];
    },
  ],
  ["revenue_growth", "Revenue growth, year on year", (n) => [percent(n.revenueGrowth), null]],
  ["profit_growth", "Profit growth, year on year", (n) => [percent(n.earningsGrowth), null]],
  [
    "cash_conversion",
    "Cash left after investment",
    (n) => [
      n.freeCashflow != null && n.operatingCashflow != null && n.operatingCashflow > 0
        ? percent(n.freeCashflow / n.operatingCashflow)
        : "—",
      null,
    ],
  ],
  ["debt_level", "Debt to equity", (n) => [n.debtToEquity == null ? "—" : `${(n.debtToEquity / 100).toFixed(2)}×`, null]],
  [
    "price_trend",
    "Share price",
    (n) => [
      n.price ? formatINR(n.price) : "—",
      n.twoHundredDayAverage ? `200-day average ${formatINR(n.twoHundredDayAverage)}` : null,
    ],
  ],
  [
    "analyst_view",
    "Analyst rating (1 buy, 5 sell)",
    (n) => [
      n.recommendationMean == null ? "—" : n.recommendationMean.toFixed(1),
      n.analystCount ? `${n.analystCount} analysts` : null,
    ],
  ],
];

/** The Yahoo figures behind the code-scored questions this report asked. */
export function figureRows(numbers: NumbersInput, answers: Answer[]): FigureRow[] {
  return FIGURES.flatMap(([id, label, read]) => {
    const answer = answers.find((a) => a.questionId === id);
    if (!answer) return [];
    const [value, against] = read(numbers);
    return [{ id, label, value, against, score: answer.score }];
  });
}

/** The numbers-area questions that have no figure to show: lender ones, or all of them on an old report. */
export function questionsWithoutFigures(report: Report): Question[] {
  const shown = new Set(numbersFigureRows(report).map((r) => r.id));
  // "valuation" sat in this area before valuation became its own area.
  const old = isOld(report.pillars ?? []);
  return questionsFor(report).filter((q) => (q.pillar === "reality" || (old && q.id === "valuation")) && !shown.has(q.id) && report.answers.some((a) => a.questionId === q.id));
}

const PACK_REASON = {
  lender: "Not meaningful for a lender; replaced by lending questions.",
  it_services: "",
  pharma: "",
  government: "",
};

/** Core questions this report did not ask, with the reason. */
export function leftOut(report: Report): { id: string; text: string; reason: string }[] {
  const plan = report.questionPlan;
  if (!plan) return [];
  const text = (id: string) => QUESTIONS.find((q) => q.id === id)?.text ?? id.replaceAll("_", " ");
  return [
    ...plan.notApplicable.map((n) => ({ id: n.questionId, text: text(n.questionId), reason: n.reason })),
    ...plan.packs.flatMap((p) => PACKS[p].switchesOff.map((id) => ({ id, text: text(id), reason: PACK_REASON[p] }))),
  ];
}

/** How the score is worked out: each scored area's score, its share of the weight, and the points it adds. */
export function scoreBreakdown(
  pillars: PillarResult[]
): { id: PillarId; label: string; score: number; weight: number; points: number }[] {
  const points = new Map(contributions(pillars).map((c) => [c.id, c.points]));
  const scored = pillars.filter((p) => p.score !== null);
  const total = scored.reduce((sum, p) => sum + weightOf(pillars, p.id), 0);
  return scored.map((p) => ({
    id: p.id,
    label: areaLabel(pillars, p.id),
    score: p.score!,
    weight: (weightOf(pillars, p.id) * 100) / total,
    points: points.get(p.id)!,
  }));
}


/** Where the needle points: -90 degrees for -100, +90 for +100. */
export const dialAngle = (score: number) => Math.round(Math.min(100, Math.max(-100, score)) * 0.9 * 10) / 10;

/** The verdict ranges as stretches of the dial, from most bearish to most bullish. */
export const DIAL_BANDS: { label: string; from: number; to: number; tone: -2 | -1 | 0 | 1 | 2 }[] = [
  { label: "Strong bearish", from: -100, to: -50, tone: -2 },
  { label: "Bearish", from: -50, to: -15, tone: -1 },
  { label: "Neutral", from: -15, to: 15, tone: 0 },
  { label: "Bullish", from: 15, to: 50, tone: 1 },
  { label: "Strong bullish", from: 50, to: 100, tone: 2 },
];

/** One plain sentence on which area lifted the score most and which held it back most. */
export function summaryLine(pillars: PillarResult[]): string | null {
  const rows = scoreBreakdown(pillars);
  if (rows.length < 2) return null;
  const top = rows.reduce((best, r) => (r.points > best.points ? r : best));
  const bottom = rows.reduce((worst, r) => (r.points < worst.points ? r : worst));
  const name = (r: { label: string }) => r.label.toLowerCase();
  if (top.points === 0 && bottom.points === 0) return "No area moved the score much.";
  if (top.points <= 0) return `Pulled down most by ${name(bottom)}; nothing lifted it much.`;
  if (bottom.points >= 0) return `Lifted most by ${name(top)}; nothing pulled it down much.`;
  return `Lifted most by ${name(top)}; held back most by ${name(bottom)}.`;
}

/**
 * Colour for small signed text. The app's green is too light for small text on white, so the
 * Sentiment page uses a darker shade of it (the same green in dark mode).
 */
export function toneText(n: number | null): string {
  if (n === null || n === 0) return "text-muted-foreground";
  return n > 0 ? "text-gain-text" : "text-loss";
}

/** A tinted chip behind a signed number. */
export function toneChip(n: number | null): string {
  if (n === null || n === 0) return "bg-muted text-muted-foreground";
  return n > 0 ? "bg-gain/10 text-gain-text" : "bg-loss/10 text-loss";
}

/** The figure rows for the numbers step. P/E against peers moves to the price step once valuation is its own area. */
export function numbersFigureRows(report: Report): FigureRow[] {
  if (!report.numbers) return [];
  const rows = figureRows(report.numbers, report.answers);
  return isOld(report.pillars ?? []) ? rows : rows.filter((r) => r.id !== "valuation");
}

export type LensWord = "Attractive" | "Fair" | "Expensive" | "Strong" | "Average" | "Weak" | "Doesn't apply" | "Not answered";

/** A lens score as a plain word. Buffett's quality lens judges the business, not the price. */
export function lensWord(score: AnswerScore | null, id = "", notApplicable = false): LensWord {
  if (score === null) return notApplicable ? "Doesn't apply" : "Not answered";
  if (id === "buffett_quality") return score > 0 ? "Strong" : score < 0 ? "Weak" : "Average";
  return score > 0 ? "Attractive" : score < 0 ? "Expensive" : "Fair";
}

/** Short names for the price lenses; the judgment questions show their own text. */
export const LENS_NAME: Record<string, string> = {
  valuation: "Against similar companies",
  graham_value: "Graham",
  lynch_value: "Lynch",
  buffett_quality: "Buffett: quality",
  owner_yield: "Buffett: cash return",
  growth_upside: "Growth investor",
  own_history: "Its own past",
  pb_value: "Price to book",
};

export interface ValuationRow {
  id: string;
  name: string;
  word: LensWord;
  score: AnswerScore | null;
  reason: string;
  sourceIds: string[];
}

/** One row per valuation question this report asked; none for reports from before the valuation area. */
export function valuationRows(report: Report): ValuationRow[] {
  if (isOld(report.pillars ?? [])) return [];
  return questionsFor(report)
    .filter((q) => q.pillar === "valuation")
    .map((q) => {
      const a = report.answers.find((x) => x.questionId === q.id);
      const score = a?.score ?? null;
      return { id: q.id, name: LENS_NAME[q.id] ?? q.text, word: lensWord(score, q.id, !!a?.notApplicable), score, reason: a?.reason ?? "", sourceIds: a?.sourceIds ?? [] };
    });
}

