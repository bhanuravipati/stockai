import { test } from "node:test";
import assert from "node:assert/strict";
import { parseProgress, stepState, type StepId, type StepState } from "./progress";
import { QUESTIONS } from "./questions";
import type { Answer, PillarResult, Report } from "./types";
import { areaLabel, contributions, LENS_NAME, lensWord, numbersFigureRows, valuationRows, DIAL_BANDS, weightOf, toneChip, toneText, dialAngle, figureRows, scoreBreakdown, summaryLine, leftOut, questionsFor, questionsWithoutFigures, scalePosition } from "./view";

const pillar = (id: PillarResult["id"], score: number | null): PillarResult => ({ id, score, answered: score === null ? 0 : 1, total: 1 });
const answer = (questionId: string, score: Answer["score"]): Answer => ({ questionId, score, reason: "r", sourceIds: ["yahoo"] });

test("a report with no questions falls back to the core list", () => {
  assert.deepEqual(questionsFor({} as Report), QUESTIONS);
});

test("a pack question keeps its own text", () => {
  const questions = [{ id: "bad_loans", pillar: "reality" as const, text: "Are bad loans low and falling?" }];
  assert.deepEqual(questionsFor({ questions } as Report), questions);
});

test("contributions add up to the score within 1", () => {
  const parts = contributions([pillar("macro", 20), pillar("edge", 70), pillar("execution", -10), pillar("reality", 33)]);
  const score = Math.round((20 * 20 + 70 * 30 - 10 * 30 + 33 * 20) / 100);
  assert.ok(Math.abs(parts.reduce((s, p) => s + p.points, 0) - score) <= 1);
});

test("an unscored pillar contributes nothing and leaves the others the whole weight", () => {
  const parts = contributions([pillar("macro", null), pillar("edge", 40)]);
  assert.deepEqual(parts, [{ id: "edge", points: 40 }]);
});

test("scale position is 0, 50, 100 at -100, 0, +100", () => {
  assert.deepEqual([-100, 0, 100].map(scalePosition), [0, 50, 100]);
});

test("figures show their comparison and score", () => {
  const rows = figureRows(
    { price: 110, twoHundredDayAverage: 100, peRatio: 20, peerPeRatios: [10, 30], debtToEquity: 45 },
    [answer("valuation", 1), answer("price_trend", 1), answer("debt_level", 1)]
  );
  assert.deepEqual(rows.map((r) => r.id), ["valuation", "debt_level", "price_trend"]);
  assert.equal(rows[0].value, "20.0");
  assert.equal(rows[0].against, "similar companies 20.0");
  assert.equal(rows[1].value, "0.45×");
  assert.match(rows[2].against!, /200-day average ₹100/);
});

test("a figure with no data is kept with a null score", () => {
  const [row] = figureRows({ peerPeRatios: [] }, [answer("revenue_growth", null)]);
  assert.deepEqual([row.id, row.value, row.score], ["revenue_growth", "—", null]);
});

test("questions without a figure row are listed, so an old report keeps its reasons", () => {
  const old = { answers: [answer("valuation", 1), answer("debt_level", 0)] } as Report;
  assert.equal(questionsWithoutFigures(old).some((q) => q.id === "valuation"), true);
  const current = { ...old, numbers: { peerPeRatios: [] } } as Report;
  const ids = questionsWithoutFigures(current).map((q) => q.id);
  assert.equal(ids.includes("valuation") || ids.includes("debt_level"), false);
});

test("left-out questions show their own text and why, including a pack's switch-offs", () => {
  const report = {
    questionPlan: { packs: ["lender"], added: [], rejected: [], notApplicable: [{ questionId: "policy_support", reason: "r" }] },
  } as unknown as Report;
  const rows = leftOut(report);
  assert.deepEqual(rows[0], { id: "policy_support", text: QUESTIONS.find((q) => q.id === "policy_support")!.text, reason: "r" });
  assert.deepEqual(rows.slice(1).map((r) => r.id), ["revenue_growth", "cash_conversion", "debt_level", "owner_yield"]);
  assert.match(rows[1].reason, /lender/i);
  assert.deepEqual(leftOut({} as Report), []);
});

test("the score breakdown shows each area's score, weight and points, adding up to the score", () => {
  const rows = scoreBreakdown([pillar("macro", 50), pillar("edge", 14), pillar("execution", 29), pillar("reality", 30)]);
  assert.deepEqual(
    rows.map((r) => [r.id, r.score, r.weight, r.points]),
    [["macro", 50, 20, 10], ["edge", 14, 30, 4], ["execution", 29, 30, 9], ["reality", 30, 20, 6]]
  );
  assert.equal(rows.reduce((s, r) => s + r.points, 0), 29);
  assert.equal(rows[0].label, "Macro and policy");
});

test("an area with no score shares out its weight to the others", () => {
  const rows = scoreBreakdown([pillar("macro", null), pillar("edge", 40), pillar("execution", 40), pillar("reality", 40)]);
  assert.deepEqual(rows.map((r) => [r.id, r.weight]), [["edge", 37.5], ["execution", 37.5], ["reality", 25]]);
});

test("the dial runs from -90 to +90 degrees and clamps", () => {
  assert.equal(dialAngle(-100), -90);
  assert.equal(dialAngle(0), 0);
  assert.equal(dialAngle(29), 26.1);
  assert.equal(dialAngle(250), 90);
  assert.equal(dialAngle(-250), -90);
});

test("dial bands follow the verdict ranges", () => {
  assert.deepEqual(DIAL_BANDS.map((b) => [b.from, b.to]), [[-100, -50], [-50, -15], [-15, 15], [15, 50], [50, 100]]);
});

test("the summary names the area that lifted and the one that held back", () => {
  const p = [pillar("macro", 50), pillar("edge", -20), pillar("execution", 29), pillar("reality", 30)];
  assert.equal(summaryLine(p), "Lifted most by macro and policy; held back most by competitive edge.");
});

test("the summary with nothing negative says so", () => {
  const p = [pillar("macro", 50), pillar("edge", 14), pillar("execution", 29), pillar("reality", 30)];
  assert.equal(summaryLine(p), "Lifted most by macro and policy; nothing pulled it down much.");
});

test("the summary with nothing positive says so", () => {
  const p = [pillar("macro", -50), pillar("edge", -14)];
  assert.equal(summaryLine(p), "Pulled down most by macro and policy; nothing lifted it much.");
});

test("no summary with one scored area or none", () => {
  assert.equal(summaryLine([pillar("macro", 50)]), null);
  assert.equal(summaryLine([]), null);
});

test("no area moving the score is said plainly, not as pulled down", () => {
  assert.equal(summaryLine([pillar("macro", 0), pillar("edge", 0)]), "No area moved the score much.");
});

test("small green text uses the darker readable shade", () => {
  assert.equal(toneText(2), "text-gain-text");
  assert.equal(toneText(-1), "text-loss");
  assert.equal(toneText(0), "text-muted-foreground");
  assert.equal(toneText(null), "text-muted-foreground");
  assert.equal(toneChip(1), "bg-gain/10 text-gain-text");
  assert.equal(toneChip(-2), "bg-loss/10 text-loss");
});

test("reports from before the valuation area keep their old weights and label", () => {
  const old = [pillar("macro", 50), pillar("edge", 14), pillar("execution", 29), pillar("reality", 30)];
  assert.deepEqual(["macro", "edge", "execution", "reality"].map((id) => weightOf(old, id as PillarResult["id"])), [20, 30, 30, 20]);
  assert.equal(areaLabel(old, "reality"), "Valuation and financials");
  const now = [...old, pillar("valuation", null)];
  assert.deepEqual(["macro", "edge", "execution", "reality", "valuation"].map((id) => weightOf(now, id as PillarResult["id"])), [15, 25, 25, 15, 20]);
  assert.equal(areaLabel(now, "reality"), "Financial health");
});

test("a current report's breakdown uses the new weights", () => {
  const rows = scoreBreakdown([pillar("macro", 60), pillar("edge", 70), pillar("execution", 40), pillar("reality", -30), pillar("valuation", 10)]);
  assert.deepEqual(rows.map((r) => [r.weight, r.points]), [[15, 9], [25, 18], [25, 10], [15, -4], [20, 2]]);
});

test("each lens score reads as a plain word", () => {
  assert.deepEqual([2, 1, 0, -1, -2, null].map((n) => lensWord(n as Answer["score"])), [
    "Attractive", "Attractive", "Fair", "Expensive", "Expensive", "Not answered",
  ]);
  assert.equal(LENS_NAME.graham_value, "Graham");
  assert.equal(LENS_NAME.own_history, "Its own past");
});

const withValuation = (answers: Answer[]) =>
  ({
    answers,
    pillars: [pillar("macro", 10), pillar("valuation", 20)],
    numbers: { peRatio: 14, peerPeRatios: [20, 20] },
    questions: QUESTIONS,
  }) as unknown as Report;

test("the price step lists the valuation questions asked, lenses named, judgment questions by their text", () => {
  const rows = valuationRows(withValuation([answer("graham_value", 1), answer("premium_justified", -1)]));
  assert.deepEqual(rows.map((r) => r.id), [
    "valuation", "graham_value", "lynch_value", "buffett_quality", "owner_yield",
    "growth_upside", "own_history", "premium_justified", "margin_of_safety",
  ]);
  const graham = rows.find((r) => r.id === "graham_value")!;
  assert.deepEqual([graham.name, graham.word, graham.score], ["Graham", "Attractive", 1]);
  const premium = rows.find((r) => r.id === "premium_justified")!;
  assert.equal(premium.name, QUESTIONS.find((q) => q.id === "premium_justified")!.text);
  assert.equal(rows.find((r) => r.id === "lynch_value")!.word, "Not answered");
});

test("an old report has no price step rows and keeps P/E in the numbers step", () => {
  const old = { answers: [answer("valuation", 1)], pillars: [pillar("reality", 10)], numbers: { peRatio: 14, peerPeRatios: [20, 20] } } as unknown as Report;
  assert.deepEqual(valuationRows(old), []);
  assert.ok(numbersFigureRows(old).some((r) => r.id === "valuation"));
  assert.ok(!numbersFigureRows(withValuation([answer("valuation", 1)])).some((r) => r.id === "valuation"));
});

test("the agent's valuation progress step is understood", () => {
  assert.deepEqual(parseProgress('PROGRESS {"step":"valuation","state":"working"}'), { step: "valuation", state: "working" });
});

test("Buffett quality speaks of the business, not the price; unanswered is not 'doesn't apply'", () => {
  assert.deepEqual([2, 0, -1].map((n) => lensWord(n as Answer["score"], "buffett_quality")), ["Strong", "Average", "Weak"]);
  assert.equal(lensWord(null, "premium_justified"), "Not answered");
  assert.equal(lensWord(null, "graham_value", true), "Doesn't apply");
});

test("a job started before a step existed shows that step as waiting", () => {
  assert.equal(stepState({ company: "done" } as Partial<Record<StepId, StepState>>, "valuation"), "waiting");
  assert.equal(stepState({ company: "done" }, "company"), "done");
});
