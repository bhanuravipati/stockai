/** The ranked list of a finished run. Pure and client-safe: the page ranks again when a setting changes, with no request. */
import { COUNTED_QUESTIONS, isAlleged, isCounted, judge } from "./score";
import type { GroupScore, JudgeInput, JudgeOptions, Judgement, RiskFacts, ValuationFacts, Verdict } from "./score-types";
import type { CompanyOutput, PickPoint } from "./types";

/** What the page needs from one saved report. */
export interface WinnerCard {
  symbol: string;
  name: string;
  industry: string | null;
  reused: boolean;
  groups: GroupScore[];
  risk: RiskFacts;
  redFlags: CompanyOutput["redFlags"];
  objections: CompanyOutput["objections"];
  research: NonNullable<JudgeInput["research"]>;
  headline: PickPoint | null;
  caseAgainst: PickPoint | null;
  removedByReview: number;
  pricedAt: string;
  researchedAt: string;
  valuation?: ValuationFacts;
}

export interface Reliability {
  /** Of the answers that move the score, how many there are. */
  answered: number;
  countable: number;
  /** The company's own reports that were read, in plain words. */
  reports: string[];
  /** Claims the checker took out. */
  removed: number;
}

export interface Winner {
  card: WinnerCard;
  judgement: Judgement;
  /** The holding times that would give another verdict. */
  otherHolds: { hold: JudgeOptions["hold"]; verdict: Verdict }[];
  worry: string | null;
  /** Serious problems, open allegations and serious objections, one sentence each. */
  serious: string[];
  facts: Reliability;
}

const ORDER: Verdict[] = ["top_pick", "wait", "skip", "not_enough_data"];
const HOLDS: JudgeOptions["hold"][] = ["short", "medium", "long"];
const REPORT_WORDS: Record<string, string> = { annual_report: "annual report", transcript: "earnings call", presentation: "investor presentation" };

/** A full stop ends a sentence only before a capital letter, so "Rs. 40" and "1.5%" stay whole. */
export const firstSentence = (text: string): string => text.trim().split(/(?<=[.!?])\s+(?=[A-Z])/)[0];

export function reliability(research: WinnerCard["research"], removed: number): Reliability {
  const read = new Set(research.documents.filter((d) => d.status === "used").map((d) => d.kind));
  return {
    answered: research.answers.filter((a) => a.score !== null && isCounted(a.questionId, research.byCode)).length,
    countable: COUNTED_QUESTIONS,
    reports: Object.entries(REPORT_WORDS).filter(([kind]) => read.has(kind)).map(([, words]) => words),
    removed,
  };
}

function winner(card: WinnerCard, options: JudgeOptions): Winner {
  const judgement = judge(card, options);
  const worst = [...card.objections].sort((a, b) => b.severity - a.severity)[0];
  return {
    card,
    judgement,
    otherHolds: HOLDS.filter((hold) => hold !== options.hold)
      .map((hold) => ({ hold, verdict: judge(card, { ...options, hold }).verdict }))
      .filter(({ verdict }) => verdict !== judgement.verdict),
    worry: card.caseAgainst?.title ?? (worst ? firstSentence(worst.text) : null),
    serious: [
      ...card.redFlags.map((f) => `${isAlleged(f) ? "Open allegation, not proven" : "Serious problem"}: ${firstSentence(f.detail)}`),
      ...card.objections.filter((o) => o.severity === 3).map((o) => firstSentence(o.text)),
    ],
    facts: reliability(card.research, card.removedByReview),
  };
}

export function rankWinners(cards: WinnerCard[], options: JudgeOptions): Winner[] {
  return cards.map((card) => winner(card, options)).sort((a, b) =>
    ORDER.indexOf(a.judgement.verdict) - ORDER.indexOf(b.judgement.verdict) ||
    (b.judgement.exactTotal ?? -1) - (a.judgement.exactTotal ?? -1) ||
    a.card.name.localeCompare(b.card.name));
}
