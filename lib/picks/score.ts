/** Scoring and verdicts for Ready to Buy (spec section 11). Pure, client-safe, no AI. */
import { median } from "@/lib/sentiment/numbers";
import type {
  EvidenceStrength,
  GroupId,
  GroupScore,
  JudgeInput,
  JudgeOptions,
  Judgement,
  PriceFacts,
  RiskFacts,
  ScoredItem,
} from "./score-types";
import type { CompanyOutput, Technicals } from "./types";

export const GROUPS: { id: GroupId; label: string; weight: number }[] = [
  { id: "record", label: "Record", weight: 15 },
  { id: "price", label: "Price", weight: 10 },
  { id: "business", label: "Business", weight: 10 },
  { id: "growth", label: "Future growth", weight: 25 },
  { id: "technicals", label: "Technicals", weight: 15 },
  { id: "news", label: "Company news", weight: 10 },
  { id: "industry", label: "Industry", weight: 5 },
  { id: "economy", label: "Economy", weight: 0 },
  { id: "analysts", label: "Analysts", weight: 5 },
];
/** 95: crowd mood had the other 5 and was dropped, as no company ever had enough public discussion. The economy's 3 went to news and industry when its answers stopped counting. */
export const ALL_WEIGHTS = GROUPS.reduce((sum, g) => sum + g.weight, 0);

const NO_EVIDENCE = "No reliable evidence was found either way.";
const MIN_COVERAGE = 60;
const STRONG_COVERAGE = 85;
const PARTIAL_COVERAGE = 70;
const SKIP_BELOW = 50;
/** An average hides one grave risk among many good marks, and conduct is not part of it, so it is taken off the total, once. */
const SERIOUS_OBJECTION_POINTS = 10;
const TOP_PICK_AT = 65;
/** A rule of thumb. Researching a company twice may move its score by up to 8. */
const CLOSE_CALL_POINTS = 3;
const WEAK_TECHNICALS_BELOW = 45;
const MIN_ANALYSTS = 3;
const MIN_HISTORY_YEARS = 3;
const LOW_RISK_MIN_MCAP = 20_000 * 1e7; // ₹20,000 Cr in rupees
const LOW_RISK_MAX_BETA = 1.2;
const LOW_RISK_MAX_DEBT = 100; // Yahoo percent: 100 = 1x equity
const MEDIUM_RISK_MAX_BETA = 1.6;

const AGENT_GROUP_QUESTIONS: Record<
  Exclude<GroupId, "record" | "price" | "technicals" | "analysts">,
  string[]
> = {
  business: ["cash_backed", "management_delivery", "governance", "advantage"],
  growth: ["order_book", "expansion", "vision", "guidance"],
  news: ["latest_results", "news_flow", "current_driver", "clean_record"],
  industry: ["demand", "competition", "industry_future"],
  economy: ["world", "india", "policy"],
};

/**
 * What the research answers reliably enough to count. Over 23 graded reports of six companies these five were right about 82% of
 * the time, against 61% for all 18. The others are shown as less certain and move no points.
 * See docs/superpowers/plans/2026-12-24-answer-one-question-at-a-time.md.
 */
const RELIABLE = new Set(["latest_results", "guidance", "competition", "order_book", "current_driver"]);

/** How many answers can count: the reliable ones, and cash behind the profit when code works it out. */
export const COUNTED_QUESTIONS = RELIABLE.size + 1;

/** `byCode`: questions code answered from the accounts, which always count. */
export const isCounted = (questionId: string, byCode: string[] = []): boolean => RELIABLE.has(questionId) || byCode.includes(questionId);

/** Questions too important to be blank behind the word "strong", as they read in a sentence. */
const KEY_QUESTIONS: Record<string, string> = {
  cash_backed: "cash behind the profit",
  management_delivery: "management's promises",
  governance: "governance",
  clean_record: "penalties and disputes",
};
const OWN_REPORTS = ["annual_report", "transcript", "presentation"];

const RED_FLAG_WORDS: Record<CompanyOutput["redFlags"][number]["type"], string> = {
  auditor: "an auditor concern",
  fraud_action: "regulatory action for fraud or manipulation",
  default_or_downgrade: "a default or sharp rating downgrade",
  promoter_pledge: "high and rising promoter share pledge",
};

const finite = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

const positive = (value: number | null | undefined): value is number =>
  finite(value) && value > 0;

/** Clears away the last bits of decimal arithmetic, so that an exact 65 is not read as 64.99999999. */
const exact = (value: number) => Math.round(value * 1e9) / 1e9;

/** Lower is better: first limit the value is at or below gives +2, +1, 0, -1; else -2. */
function atMost(value: number, limits: [number, number, number, number]): number {
  const index = limits.findIndex((limit) => value <= limit);
  return ([2, 1, 0, -1] as const)[index] ?? -2;
}

function groupScoreFromItems(id: GroupId, items: ScoredItem[]): GroupScore {
  const known = items.flatMap((item) => (finite(item.score) && item.counted !== false ? [item.score] : []));
  const score =
    known.length > 0
      ? 50 + (25 * known.reduce((sum, n) => sum + n, 0)) / known.length
      : null;
  return { id, score, items };
}

/** Holding-time weights matching spec section 11, summing to ALL_WEIGHTS. */
export function weightsForHold(hold: JudgeOptions["hold"]): Record<GroupId, number> {
  const base = Object.fromEntries(GROUPS.map((g) => [g.id, g.weight])) as Record<GroupId, number>;
  if (hold === "medium") return base;

  const coreTarget = hold === "short" ? 25 : 40;
  const growthTarget = hold === "short" ? 15 : 35;
  const techTarget = hold === "short" ? 30 : 5;
  const newsTarget = hold === "short" ? 20 : 10;

  return {
    record: (base.record * coreTarget) / 35,
    price: (base.price * coreTarget) / 35,
    business: (base.business * coreTarget) / 35,
    growth: growthTarget,
    technicals: techTarget,
    news: (base.news * newsTarget) / 15,
    industry: (base.industry * newsTarget) / 15,
    economy: (base.economy * newsTarget) / 15,
    analysts: base.analysts,
  };
}

export function priceItems(facts: PriceFacts): ScoredItem[] {
  const ratioBands: [number, number, number, number] = [0.6, 0.85, 1.15, 1.5];

  let peIndustry: ScoredItem;
  if (facts.lossMaking) {
    peIndustry = {
      id: "pe_industry",
      label: "P/E vs industry",
      score: -2,
      text: "The company made a loss in its latest year.",
    };
  } else if (!positive(facts.pe) || !positive(facts.industryPe)) {
    peIndustry = {
      id: "pe_industry",
      label: "P/E vs industry",
      score: null,
      text: "Not enough P/E data to compare with its industry.",
    };
  } else {
    const ratio = facts.pe / facts.industryPe;
    peIndustry = {
      id: "pe_industry",
      label: "P/E vs industry",
      score: atMost(ratio, ratioBands),
      text: `P/E is ${facts.pe.toFixed(1)} against ${facts.industryPe.toFixed(1)} for its industry.`,
    };
  }

  let pbIndustry: ScoredItem;
  if (!positive(facts.pb) || !positive(facts.industryPb)) {
    pbIndustry = {
      id: "pb_industry",
      label: "P/B vs industry",
      score: null,
      text: "Not enough P/B data to compare with its industry.",
    };
  } else {
    const ratio = facts.pb / facts.industryPb;
    pbIndustry = {
      id: "pb_industry",
      label: "P/B vs industry",
      score: atMost(ratio, ratioBands),
      text: `P/B is ${facts.pb.toFixed(2)} against ${facts.industryPb.toFixed(2)} for its industry.`,
    };
  }

  const validPast = facts.pastPe.filter(positive);
  let peHistory: ScoredItem;
  if (facts.lossMaking) {
    peHistory = {
      id: "pe_history",
      label: "P/E vs own history",
      score: null,
      text: "Not used while the company is making a loss.",
    };
  } else if (!positive(facts.pe) || validPast.length < MIN_HISTORY_YEARS) {
    peHistory = {
      id: "pe_history",
      label: "P/E vs own history",
      score: null,
      text: "Fewer than 3 profitable past years to compare with.",
    };
  } else {
    const usual = median(validPast);
    const ratio = facts.pe / usual;
    peHistory = {
      id: "pe_history",
      label: "P/E vs own history",
      score: atMost(ratio, ratioBands),
      text: `P/E is ${facts.pe.toFixed(1)} against its usual ${usual.toFixed(1)} over ${validPast.length} years.`,
    };
  }

  return [peIndustry, pbIndustry, peHistory];
}

export function analystItem(rating: { mean: number | null; count: number | null }): ScoredItem {
  if (!finite(rating.mean) || !finite(rating.count) || rating.count < MIN_ANALYSTS) {
    return {
      id: "analyst_rating",
      label: "Analyst rating",
      score: null,
      text: "Fewer than 3 analysts cover this company.",
    };
  }
  return {
    id: "analyst_rating",
    label: "Analyst rating",
    score: atMost(rating.mean, [1.5, 2.2, 2.8, 3.5]),
    text: `${rating.count} analysts average ${rating.mean.toFixed(1)} on a scale from 1 (most positive) to 5 (most negative).`,
  };
}

export function groupScores(input: {
  record: ScoredItem[];
  price: ScoredItem[];
  analyst: ScoredItem;
  technicals: Technicals | null;
  answers: CompanyOutput["answers"];
  questions: { id: string; label: string }[];
}): GroupScore[] {
  const answersById = new Map(input.answers.map((a) => [a.questionId, a]));
  const labelsById = new Map(input.questions.map((q) => [q.id, q.label]));

  const agentItems = (ids: string[]): ScoredItem[] =>
    ids.map((id) => {
      const label = labelsById.get(id) ?? id;
      const answer = answersById.get(id);
      if (!answer || answer.score === null || answer.sourceIds.length === 0) {
        return { id, label, score: null, text: NO_EVIDENCE };
      }
      return { id, label, score: answer.score, text: answer.reason };
    });

  return GROUPS.map(({ id }): GroupScore => {
    switch (id) {
      case "record":
        return groupScoreFromItems("record", input.record);
      case "price":
        return groupScoreFromItems("price", input.price);
      case "analysts":
        return groupScoreFromItems("analysts", [input.analyst]);
      case "technicals":
        return {
          id: "technicals",
          score: input.technicals?.score ?? null,
          items: (input.technicals?.signals ?? []).map((signal) => ({
            id: signal.id,
            label: signal.label,
            score: signal.points,
            text: signal.sentence,
          })),
        };
      default:
        return groupScoreFromItems(id, agentItems(AGENT_GROUP_QUESTIONS[id]));
    }
  });
}

/** The groups scored on the counted answers alone. Used when a report is shown, so older reports follow the same rule. */
export function forScoring(groups: GroupScore[], byCode?: string[]): GroupScore[] {
  return groups.map((group) => {
    if (!(group.id in AGENT_GROUP_QUESTIONS) || !group.items.length) return group;
    return groupScoreFromItems(group.id, group.items.map((i) => ({ ...i, counted: isCounted(i.id, byCode) })));
  });
}

/** A grave matter of law, regulation, fraud or default. The AI also calls a dip in the share price serious, so its severity alone moves no points. */
const isGrave = (o: CompanyOutput["objections"][number]) => o.severity === 3 && o.questionId === "clean_record";

/** A claim that nobody has ruled on yet. It weighs like a grave open matter, and does not decide the verdict alone. */
export const isAlleged = (f: CompanyOutput["redFlags"][number]) => f.stage === "alleged";

/** The groups with the answer on conduct at its lowest mark while a grave matter is open. Applying it twice changes nothing. */
export function withObjections(groups: GroupScore[], objections: CompanyOutput["objections"], redFlags: CompanyOutput["redFlags"] = []): GroupScore[] {
  const disputed = new Set<string | null>([...objections.filter(isGrave).map((o) => o.questionId), ...(redFlags.some(isAlleged) ? ["clean_record"] : [])]);
  return groups.map((group) => {
    if (!group.items.some((i) => disputed.has(i.id) && finite(i.score) && i.score > -2)) return group;
    const items = group.items.map((i) =>
      disputed.has(i.id) && finite(i.score) && i.score > -2 ? { ...i, score: -2, text: `${i.text} Marked lowest because a serious matter is still open.`.trim() } : i
    );
    return groupScoreFromItems(group.id, items);
  });
}

/** How much the research can carry, whatever share of the score has an answer. */
function evidenceLimit(research: JudgeInput["research"]): { most: EvidenceStrength; note: string | null } {
  if (!research) return { most: "strong", note: null };
  const read = new Set(research.documents.filter((d) => d.status === "used").map((d) => d.kind));
  if (!OWN_REPORTS.some((kind) => read.has(kind))) {
    return { most: "thin", note: "None of the company's own reports was read, so this rests on web pages." };
  }
  const answered = new Set(research.answers.filter((a) => a.score !== null).map((a) => a.questionId));
  const missing = [
    ...(read.has("annual_report") ? [] : ["the annual report"]),
    ...Object.entries(KEY_QUESTIONS).filter(([id]) => !answered.has(id)).map(([, words]) => words),
  ];
  return missing.length ? { most: "partial", note: `Not settled or not read: ${missing.join(", ")}.` } : { most: "strong", note: null };
}

/** The groups as they count: only the reliable answers, and a grave open matter at its lowest mark. */
export const countedGroups = (input: JudgeInput): GroupScore[] =>
  withObjections(forScoring(input.groups, input.research?.byCode), input.objections, input.redFlags);

/** Older reports hold Yahoo's volatility, which is wrong for Indian shares. */
const swing = (risk: RiskFacts): number | null => (risk.betaIndex === "nifty" && finite(risk.beta) ? risk.beta : null);

/** Why a top pick does not suit the chosen risk, or null when no known figure is over a limit. */
function riskLimit(risk: RiskFacts, chosen: JudgeOptions["risk"]): string | null {
  const beta = swing(risk);
  if (chosen === "low") {
    if (finite(risk.marketCap) && risk.marketCap < LOW_RISK_MIN_MCAP) return "Strong company, but smaller than the ₹20,000 Cr low-risk limit.";
    if (beta !== null && beta > LOW_RISK_MAX_BETA) return "Strong company, but its share swings more than the low-risk limit.";
    if (!risk.financial && finite(risk.debtToEquity) && risk.debtToEquity > LOW_RISK_MAX_DEBT) return "Strong company, but debt is above equity for a low-risk choice.";
  }
  if (chosen === "medium" && beta !== null && beta > MEDIUM_RISK_MAX_BETA) return "Strong company, but its share swings more than the medium-risk limit.";
  return null;
}

/** Says out loud which limits of the chosen risk could not be checked. */
function unknownRisk(risk: RiskFacts, chosen: JudgeOptions["risk"]): string | null {
  if (chosen === "high") return null;
  const unknown = [
    ...(swing(risk) === null ? ["how much its share swings"] : []),
    ...(chosen === "low" && !finite(risk.marketCap) ? ["its size"] : []),
    ...(chosen === "low" && !risk.financial && !finite(risk.debtToEquity) ? ["its debt"] : []),
  ];
  return unknown.length ? `Not known, so not checked against your ${chosen}-risk limit: ${unknown.join(", ")}.` : null;
}

export function judge(input: JudgeInput, options: JudgeOptions): Judgement {
  const { risk, redFlags, objections } = input;
  const weights = weightsForHold(options.hold);
  const byId = new Map(countedGroups(input).map((g) => [g.id, g.score]));
  const alleged = redFlags.some(isAlleged);
  const deduction = objections.some(isGrave) || alleged ? SERIOUS_OBJECTION_POINTS : 0;

  let coverage = 0;
  let weightedSum = 0;
  for (const { id } of GROUPS) {
    const score = byId.get(id) ?? null;
    if (finite(score)) {
      const w = weights[id];
      coverage += w;
      weightedSum += score * w;
    }
  }

  const average = exact(weightedSum / (coverage || 1));
  coverage = exact((coverage / ALL_WEIGHTS) * 100); // percent of the weight that has a score

  const byCoverage: EvidenceStrength =
    coverage >= STRONG_COVERAGE ? "strong" : coverage >= PARTIAL_COVERAGE ? "partial" : "thin";
  const { most, note: evidenceNote } = evidenceLimit(input.research);
  const order: EvidenceStrength[] = ["thin", "partial", "strong"];
  const evidence = order[Math.min(order.indexOf(byCoverage), order.indexOf(most))];
  const facts = { coverage, evidence, evidenceNote, deduction, riskNote: unknownRisk(risk, options.risk) };

  const hasRecord = finite(byId.get("record"));
  const hasGrowthOrNews = finite(byId.get("growth")) || finite(byId.get("news"));

  // No data beats a red flag.
  if (!hasRecord || !hasGrowthOrNews || coverage < MIN_COVERAGE) {
    const missing: string[] = [];
    if (!hasRecord) missing.push("financial record");
    if (!hasGrowthOrNews) missing.push("future growth or company news");
    if (coverage < MIN_COVERAGE) missing.push("at least 60% of the score weight");
    return {
      ...facts, total: null, exactTotal: null, closeTo: null,
      verdict: "not_enough_data", reason: `Not enough data to judge yet (missing ${missing.join(", ")}).`,
    };
  }

  const techScore = byId.get("technicals") ?? null;
  const settledFlag = redFlags.find((f) => !isAlleged(f));

  const decide = (score: number): Pick<Judgement, "verdict" | "reason"> => {
    const wait = (reason: string) => ({ verdict: "wait" as const, reason });
    if (settledFlag) return { verdict: "skip", reason: `A checked serious problem was found: ${RED_FLAG_WORDS[settledFlag.type] ?? "a checked serious problem"}.` };
    if (score < SKIP_BELOW) return { verdict: "skip", reason: "The overall score is below 50." };
    if (score < TOP_PICK_AT) return wait("Reasonable overall, but the score is below 65.");
    if (options.hold !== "long" && (!finite(techScore) || techScore < WEAK_TECHNICALS_BELOW)) {
      return wait(finite(techScore)
        ? "Strong company, but the price trend is falling or weak."
        : "Strong company, but there is not enough price history to judge the trend.");
    }
    if (alleged) return wait("Strong company, but a serious allegation is still open.");
    if (objections.some((o) => o.severity === 3)) return wait("Strong company, but a serious objection still stands.");
    if (evidence === "thin") return wait("Strong company, but the evidence is still thin.");
    const limit = riskLimit(risk, options.risk);
    return limit ? wait(limit) : { verdict: "top_pick", reason: "Strong overall score with no serious warnings." };
  };

  const exactTotal = Math.max(0, exact(average - deduction));
  const decided = decide(exactTotal);
  const closeTo = [exactTotal + CLOSE_CALL_POINTS, exactTotal - CLOSE_CALL_POINTS]
    .map((score) => decide(exact(score)).verdict)
    .find((verdict) => verdict !== decided.verdict) ?? null;
  // Round DOWN so a shown score never contradicts the verdict (e.g. 64.6 -> 64, Wait).
  return { ...facts, ...decided, total: Math.floor(exactTotal), exactTotal, closeTo };
}
