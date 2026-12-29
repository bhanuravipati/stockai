import assert from "node:assert/strict";
import { test } from "node:test";
import saved from "./fixtures/saved-scores.json";
import { GROUPS } from "./score";
import type { GroupId, GroupScore, RiskFacts } from "./score-types";
import { firstSentence, rankWinners, type WinnerCard } from "./winners";

const standard = { hold: "medium", risk: "medium" } as const;

function card(symbol: string, score: number | null, over: Partial<WinnerCard> = {}): WinnerCard {
  return {
    symbol, name: symbol, industry: null, reused: false,
    groups: GROUPS.map(({ id }) => ({ id, score, items: [] })),
    risk: { marketCap: 1e12, beta: 1, betaIndex: "nifty", debtToEquity: 10, financial: false },
    redFlags: [], objections: [],
    research: {
      answers: ["cash_backed", "management_delivery", "governance", "clean_record", "guidance"].map((questionId) => ({ questionId, score: 1 as const })),
      documents: [{ kind: "annual_report", status: "used" }], byCode: ["cash_backed"],
    },
    headline: null, caseAgainst: null, removedByReview: 0,
    pricedAt: "2026-12-23T10:00:00.000Z", researchedAt: "2026-12-23T10:00:00.000Z",
    ...over,
  };
}
const objection = (severity: 1 | 2 | 3, text: string) => ({ id: "o", severity, questionId: null, text, sourceIds: [] });
const order = (cards: WinnerCard[], options: Parameters<typeof rankWinners>[1] = standard) => rankWinners(cards, options).map((w) => w.card.symbol);

const savedCards = saved.map((s) =>
  card(s.symbol, null, {
    groups: Object.entries(s.groups).map(([id, score]) => ({ id: id as GroupId, score, items: [] }) as GroupScore),
    risk: s.risk as RiskFacts,
    objections: s.objections.map(([severity, questionId]) => ({ ...objection(severity as 1 | 2 | 3, "x"), questionId: questionId as string | null })),
    research: {
      answers: s.answered.map((questionId) => ({ questionId, score: 1 as const })),
      documents: s.documents.map((kind) => ({ kind, status: "used" as const })),
    },
  }),
);

test("the six saved reports give the scores, verdicts and order in the plan", () => {
  const table = (hold: "short" | "medium" | "long") =>
    rankWinners(savedCards, { hold, risk: "medium" }).map((w) => `${w.card.symbol} ${w.judgement.total} ${w.judgement.verdict}`);
  assert.deepEqual(table("short"), ["CGCL 67 top_pick", "HEXT 57 wait", "EMMVEE 57 wait", "INFY 51 wait", "IIFL 45 skip", "PREMIERENE 38 skip"]);
  assert.deepEqual(table("medium"), ["CGCL 65 top_pick", "EMMVEE 72 wait", "HEXT 60 wait", "INFY 52 wait", "IIFL 49 skip", "PREMIERENE 47 skip"]);
  assert.deepEqual(table("long"), ["EMMVEE 83 wait", "CGCL 64 wait", "HEXT 62 wait", "PREMIERENE 53 wait", "INFY 52 wait", "IIFL 51 wait"]);
});

test("verdict comes first, then the score before rounding, then the name", () => {
  const flagged = card("FLAG", 90, { redFlags: [{ type: "auditor", detail: "d", sourceIds: [], stage: "found" }] });
  assert.deepEqual(order([card("NONE", null), flagged, card("LOW", 55.2), card("HIGH", 55.7), card("TOP", 66)]), ["TOP", "HIGH", "LOW", "FLAG", "NONE"]);
  assert.deepEqual(order([card("B", 70), card("A", 70)]), ["A", "B"]);
});

test("the risk setting moves a company down the list", () => {
  const swings = card("SWINGS", 80, { risk: { marketCap: 1e12, beta: 1.55, betaIndex: "nifty", debtToEquity: 10, financial: false } });
  assert.deepEqual(order([swings, card("CALM", 70)]), ["SWINGS", "CALM"]);
  assert.deepEqual(order([swings, card("CALM", 70)], { hold: "medium", risk: "low" }), ["CALM", "SWINGS"]);
});

test("only the holding times that would say something else are listed", () => {
  const cgcl = rankWinners(savedCards, standard).find((w) => w.card.symbol === "CGCL")!;
  assert.deepEqual(cgcl.otherHolds, [{ hold: "long", verdict: "wait" }]);
  assert.equal(cgcl.judgement.closeTo, "wait");
  assert.deepEqual(rankWinners([card("A", 80)], standard)[0].otherHolds, []);
});

test("the main worry is the case against, or else the worst objection", () => {
  const objections = [objection(1, "Small. More."), objection(3, "It fell 1.5% to Rs. 40 today. Then it rose.")];
  const point = { title: "Cash is thin", text: "t", basedOn: [] };
  const [both] = rankWinners([card("A", 60, { caseAgainst: point, objections })], standard);
  assert.equal(both.worry, "Cash is thin");
  assert.deepEqual(both.serious, ["It fell 1.5% to Rs. 40 today."]);
  assert.equal(rankWinners([card("A", 60, { objections })], standard)[0].worry, "It fell 1.5% to Rs. 40 today.");
  assert.equal(rankWinners([card("A", 60)], standard)[0].worry, null);
  assert.equal(firstSentence("No full stop"), "No full stop");
});

test("problems and open allegations are named on the card", () => {
  const [w] = rankWinners([card("A", 60, { redFlags: [
    { type: "fraud_action", detail: "A notice was sent. It is disputed.", sourceIds: [], stage: "alleged" },
    { type: "auditor", detail: "The auditor resigned.", sourceIds: [] },
  ] })], standard);
  assert.deepEqual(w.serious, ["Open allegation, not proven: A notice was sent.", "Serious problem: The auditor resigned."]);
});

test("reliability counts the six answers that move the score, and the company's own reports", () => {
  const facts = rankWinners([card("A", 60)], standard)[0].facts;
  assert.deepEqual(facts, { answered: 2, countable: 6, reports: ["annual report"], removed: 0 });
  // An AI's answer on cash, in older reports, does not count.
  const older = card("A", 60, { research: { answers: [{ questionId: "cash_backed", score: 1 }], documents: [{ kind: "transcript", status: "wrong_period" }] } });
  assert.deepEqual(rankWinners([older], standard)[0].facts, { answered: 0, countable: 6, reports: [], removed: 0 });
});
