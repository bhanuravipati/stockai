import type { NumbersInput } from "./numbers";

export type PillarId = "macro" | "edge" | "execution" | "reality" | "valuation";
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
  /** Set when the question cannot apply to this company (a P/E test on a loss-maker); left out of coverage. */
  notApplicable?: true;
}

export type RedFlagType = "auditor" | "fraud_action" | "default_or_downgrade" | "promoter_pledge";

export interface RedFlag {
  type: RedFlagType;
  detail: string;
  sourceIds: string[];
}

export interface QuestionPlan {
  packs: PackId[];
  added: Question[];
  notApplicable: { questionId: string; reason: string }[];
  rejected: { what: string; reason: string }[];
}

/** What the agent established about the company. Unknown is null. */
export interface CompanyProfile {
  symbol: string;
  name: string;
  exchange: string;
  sector: string | null;
  industry: string | null;
  marketCap: number | null;
  size: "large" | "mid" | "small" | null;
  businessSummary: { text: string; sourceIds: string[] };
  revenueSources: { name: string; detail: string; sourceIds: string[] }[];
  isLender: boolean | null;
  isInsurer: boolean | null;
  governmentOwned: boolean | null;
  exportHeavy: boolean | null;
  cyclical: boolean | null;
  recentlyListed: boolean | null;
  sources: Source[];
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
  /** Missing on reports saved before company profiles. */
  profile?: CompanyProfile;
  questionPlan?: QuestionPlan;
  questions?: Question[];
  listVersion?: number;
  numbers?: NumbersInput;
  removedByReview?: number;
  trimmedByReview?: string[];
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
  facts?: { sector?: string; industry?: string; marketCap?: number; price?: number };
  /** A profile and question plan to reuse, or null to build them. */
  saved?: { profile: CompanyProfile; plan: QuestionPlan } | null;
}

export interface ResearchResult {
  answers: Answer[];
  redFlags: RedFlag[];
  changeTriggers: string[];
  sources: Source[];
  model: string;
  usage: { inputTokens: number; outputTokens: number; searches: number };
  profile: CompanyProfile;
  questionPlan: QuestionPlan;
  questions: Question[];
  removedByReview: number;
  /** Questions whose reason was cut down to the part the cited pages support. */
  trimmedByReview: string[];
  trace?: Record<string, unknown>;
}
