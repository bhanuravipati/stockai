export type PillarId = "macro" | "edge" | "execution" | "reality";
export type Verdict =
  | "STRONG_BULLISH"
  | "BULLISH"
  | "NEUTRAL"
  | "BEARISH"
  | "STRONG_BEARISH"
  | "NOT_ENOUGH_DATA";
export type Confidence = "HIGH" | "MEDIUM" | "LOW";
export type AnswerScore = -2 | -1 | 0 | 1 | 2;

export interface Source {
  id: string;
  url: string;
  title: string;
}

export interface Question {
  id: string;
  pillar: PillarId;
  text: string;
}

export type PackId = "lender" | "it_services" | "pharma" | "government";

/** Questions a company type adds to the core list, and core ids that do not apply to it. */
export interface Pack {
  adds: Question[];
  switchesOff: string[];
}

export interface Answer {
  questionId: string;
  score: AnswerScore | null;
  reason: string;
  sourceIds: string[];
}

export type RedFlagType = "auditor" | "fraud_action" | "default_or_downgrade" | "promoter_pledge";

export interface RedFlag {
  type: RedFlagType;
  detail: string;
  sourceIds: string[];
}

export interface PillarResult {
  id: PillarId;
  score: number | null;
  answered: number;
  total: number;
}

export interface ScoreResult {
  verdict: Verdict;
  score: number | null;
  confidence: Confidence;
  coverage: number;
  cappedByRedFlag: boolean;
  pillars: PillarResult[];
  topFor: Answer[];
  topAgainst: Answer[];
  answers: Answer[];
  redFlags: RedFlag[];
}

export interface Report extends ScoreResult {
  symbol: string;
  companyName: string;
  createdAt: string;
  researchIncluded: boolean;
  changeTriggers: string[];
  sources: Source[];
  priceAtVerdict: number | null;
  model: string | null;
  /** How the agent got there: plan, tool calls, sources per question. */
  trace?: Record<string, unknown>;
}

export interface ResearchInput {
  companyName: string;
  symbol: string;
  exchange: string;
  today: string;
  /** Yahoo figures already collected, so the agent does not search for them. */
  numbers?: Record<string, unknown>;
}

export interface ResearchResult {
  answers: Answer[];
  redFlags: RedFlag[];
  changeTriggers: string[];
  sources: Source[];
  model: string;
  usage: { inputTokens: number; outputTokens: number; searches: number };
  trace?: Record<string, unknown>;
}
