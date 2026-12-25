/** Shapes shared by the scoring code, the saved report and the pages. Types only, so client code can import it. */
import type { CompanyOutput } from "./types";
import type { PickState } from "./url";

export type GroupId =
  | "record" | "price" | "business" | "growth" | "technicals" | "news" | "industry" | "economy" | "analysts";

export interface ScoredItem {
  id: string;
  label: string;
  /** One plain sentence for the investor. */
  text: string;
  /** -2 to +2, or null when it is not known. */
  score: number | null;
  /** false: shown as less certain and left out of the score. */
  counted?: boolean;
}

export interface GroupScore {
  id: GroupId;
  /** 0 to 100, or null when none of its items is known. Not rounded. */
  score: number | null;
  items: ScoredItem[];
}

/** What the price items and the risk rules need. Every figure may be missing. */
export interface PriceFacts {
  pe: number | null;
  pb: number | null;
  /** The company's latest yearly profit is a loss. */
  lossMaking: boolean;
  industryPe: number | null;
  industryPb: number | null;
  /** Year-end P/Es, oldest first. */
  pastPe: number[];
}

export interface RiskFacts {
  /** In rupees. */
  marketCap: number | null;
  /** How much the share swings against the index in `betaIndex`: 1 means as much as the index. */
  beta: number | null;
  /** Missing on reports saved before 25 Dec 2026. They hold Yahoo's figure, which is wrong for Indian shares and is ignored. */
  betaIndex?: "nifty";
  /** Yahoo's percentage: 100 means debt equals equity. */
  debtToEquity: number | null;
  financial: boolean;
}

export type Verdict = "top_pick" | "wait" | "skip" | "not_enough_data";
export type EvidenceStrength = "strong" | "partial" | "thin";

export interface Judgement {
  /** 0 to 100, rounded down, or null when there is not enough to go on. */
  total: number | null;
  /** The total before rounding, for putting companies in order. */
  exactTotal?: number | null;
  /** The other verdict, when a score up to 3 points higher or lower would have given it. */
  closeTo?: Verdict | null;
  /** Limits of the chosen risk that could not be checked, in one sentence. */
  riskNote?: string | null;
  verdict: Verdict;
  /** One plain sentence saying which rule decided it. */
  reason: string;
  /** Share of the 100 weight that was scored, 0 to 100. */
  coverage: number;
  /** Points taken off the total for a serious objection that still stands. */
  deduction?: number;
  evidence: EvidenceStrength;
  /** Why the evidence is called weaker than its coverage suggests. */
  evidenceNote?: string | null;
}

export type JudgeInput = {
  groups: GroupScore[];
  risk: RiskFacts;
  redFlags: CompanyOutput["redFlags"];
  objections: CompanyOutput["objections"];
  /** What the research rests on; without it evidence is judged by coverage alone. */
  research?: {
    answers: Pick<CompanyOutput["answers"][number], "questionId" | "score">[];
    documents: Pick<CompanyOutput["documents"][number], "kind" | "status">[];
    byCode?: string[];
  };
};
export type JudgeOptions = Pick<PickState, "hold" | "risk">;

/** Everything code worked out for one company in one run. Saved with the research in `PickReport.report`. */
export interface Assessment {
  groups: GroupScore[];
  risk: RiskFacts;
  price: number;
  /** ISO time the price and figures were read. */
  pricedAt: string;
  /** ISO time the AI research was finished; earlier than pricedAt when it was reused. */
  researchedAt: string;
}
