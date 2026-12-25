import assert from "node:assert/strict";
import { test } from "node:test";
import { analystItem, GROUPS, groupScores, judge, priceItems, weightsForHold, withObjections, forScoring, isCounted } from "./score";
import type { GroupId, GroupScore, PriceFacts, RiskFacts } from "./score-types";
import type { Technicals } from "./types";

const near = (actual: number | null, expected: number, eps = 1e-9) => {
  assert.notEqual(actual, null, `expected ${expected}, got null`);
  assert.ok(Math.abs((actual as number) - expected) < eps, `expected ${expected}, got ${actual}`);
};

const lowRiskOk: RiskFacts = { marketCap: 50_000 * 1e7, beta: 0.9, betaIndex: "nifty", debtToEquity: 40, financial: false };

function allGroups(score: number | null, overrides: Partial<Record<GroupId, number | null>> = {}): GroupScore[] {
  return GROUPS.map(({ id }) => ({
    id,
    score: id in overrides ? (overrides[id] ?? null) : score,
    items: [],
  }));
}

function emptyTechnicals(score: number | null): Technicals {
  return {
    enoughHistory: score !== null,
    score,
    outlook: score === null ? null : score >= 60 ? "bullish" : score <= 40 ? "bearish" : "neutral",
    price: 100,
    asOf: "2026-12-22",
    rsi: { daily: 55, weekly: 55 },
    support: 90,
    resistance: 120,
    signals: [{ id: "longTrend", label: "Long trend", points: 1, sentence: "Above 200-day average." }],
    series: {
      day: { names: ["20-day", "50-day", "200-day"], points: [] },
      week: { names: ["10-week", "40-week"], points: [] },
      month: { names: ["10-month"], points: [] },
    },
  };
}

test("GROUPS and all three holding-time weight sets sum to 95, as crowd mood is no longer scored", () => {
  assert.equal(GROUPS.length, 9);
  near(GROUPS.reduce((sum, g) => sum + g.weight, 0), 95);
  for (const hold of ["short", "medium", "long"] as const) {
    const w = weightsForHold(hold);
    near(Object.values(w).reduce((sum, v) => sum + v, 0), 95);
  }
  const s = weightsForHold("short");
  near(s.record + s.price + s.business, 25);
  near(s.growth, 15);
  near(s.technicals, 30);
  near(s.news + s.industry + s.economy, 20);
  near(s.analysts, 5);

  const l = weightsForHold("long");
  near(l.record + l.price + l.business, 40);
  near(l.growth, 35);
  near(l.technicals, 5);
  near(l.news + l.industry + l.economy, 10);
  near(l.analysts, 5);
});

test("priceItems checks every ratio band boundary on both sides and loss-making rules", () => {
  const base: PriceFacts = { pe: 10, pb: 2, lossMaking: false, industryPe: 10, industryPb: 2, pastPe: [10, 10, 10] };
  const byId = (facts: PriceFacts, id: string) => priceItems(facts).find((i) => i.id === id)!;

  for (const [ratio, expected] of [
    [0.6, 2],
    [0.601, 1],
    [0.85, 1],
    [0.851, 0],
    [1.15, 0],
    [1.151, -1],
    [1.5, -1],
    [1.501, -2],
  ] as const) {
    assert.equal(byId({ ...base, pe: 10 * ratio }, "pe_industry").score, expected, `pe ratio=${ratio}`);
    assert.equal(byId({ ...base, pb: 2 * ratio }, "pb_industry").score, expected, `pb ratio=${ratio}`);
    assert.equal(byId({ ...base, pe: 10 * ratio, pastPe: [10, 10, 10] }, "pe_history").score, expected, `hist ratio=${ratio}`);
  }

  // Loss making -> pe_industry -2, pe_history null
  const loss = priceItems({ ...base, lossMaking: true });
  assert.equal(loss.find((i) => i.id === "pe_industry")!.score, -2);
  assert.equal(loss.find((i) => i.id === "pe_history")!.score, null);

  // Fewer than 3 past years -> pe_history null
  assert.equal(byId({ ...base, pastPe: [10, 12] }, "pe_history").score, null);
  // Uses median of 3+ past years: median([10, 10, 100]) = 10 -> ratio = 0.6 -> +2
  assert.equal(byId({ ...base, pe: 6, pastPe: [10, 100, 10] }, "pe_history").score, 2);

  // Non-positive or missing ratios -> null
  assert.equal(byId({ ...base, pe: 0 }, "pe_industry").score, null);
  assert.equal(byId({ ...base, pe: -5 }, "pe_industry").score, null);
  assert.equal(byId({ ...base, industryPe: null }, "pe_industry").score, null);
  assert.equal(byId({ ...base, pb: 0 }, "pb_industry").score, null);
  assert.equal(byId({ ...base, industryPb: -1 }, "pb_industry").score, null);
});

test("analystItem respects every cut-off on both sides and requires 3+ analysts", () => {
  assert.equal(analystItem({ mean: 1.2, count: 2 }).score, null);
  assert.equal(analystItem({ mean: 1.2, count: null }).score, null);
  assert.equal(analystItem({ mean: null, count: 5 }).score, null);

  for (const [mean, expected] of [
    [1.5, 2],
    [1.51, 1],
    [2.2, 1],
    [2.21, 0],
    [2.8, 0],
    [2.81, -1],
    [3.5, -1],
    [3.51, -2],
  ] as const) {
    assert.equal(analystItem({ mean, count: 3 }).score, expected, `mean=${mean}`);
  }
});

test("groupScores returns every group in order and nulls unsourced or missing agent answers", () => {
  const result = groupScores({
    record: [{ id: "roe", label: "ROE", text: "Good", score: 2 }],
    price: [{ id: "pe_industry", label: "P/E vs industry", text: "Fair", score: 0 }],
    analyst: analystItem({ mean: 1.4, count: 5 }),
    technicals: emptyTechnicals(72),
    answers: [
      { questionId: "cash_backed", score: 2, reason: "Backed by cash.", sourceIds: ["s1"] },
      // Empty sourceIds -> treated as null item!
      { questionId: "advantage", score: 2, reason: "No proof.", sourceIds: [] },
    ],
    questions: [
      { id: "cash_backed", label: "Cash backed" },
      { id: "advantage", label: "Advantage" },
    ],
  });

  assert.deepEqual(result.map((g) => g.id), GROUPS.map((g) => g.id));
  assert.equal(result.find((g) => g.id === "record")!.score, 100);
  assert.equal(result.find((g) => g.id === "price")!.score, 50);
  assert.equal(result.find((g) => g.id === "technicals")!.score, 72);
  assert.equal(result.find((g) => g.id === "analysts")!.score, 100);
  const business = result.find((g) => g.id === "business")!;
  assert.equal(business.score, 100); // only cash_backed counts
  const unsourced = business.items.find((i) => i.id === "advantage")!;
  assert.equal(unsourced.score, null);
  assert.equal(unsourced.text, "No reliable evidence was found either way.");
  const missing = business.items.find((i) => i.id === "governance")!;
  assert.equal(missing.score, null);
  assert.equal(missing.text, "No reliable evidence was found either way.");
});

test("judge enforces no-data requirements, beating even red flags", () => {
  const redFlag = [{ type: "auditor" as const, detail: "Qualified.", sourceIds: ["s1"] }];

  // Missing Record -> not_enough_data even with red flag and high scores
  const noRecord = judge(
    { groups: allGroups(90, { record: null }), risk: lowRiskOk, redFlags: redFlag, objections: [] },
    { hold: "medium", risk: "high" }
  );
  assert.equal(noRecord.verdict, "not_enough_data");
  assert.equal(noRecord.total, null);

  // Missing both growth and news -> not_enough_data
  const noGrowthOrNews = judge(
    { groups: allGroups(90, { growth: null, news: null }), risk: lowRiskOk, redFlags: redFlag, objections: [] },
    { hold: "medium", risk: "high" }
  );
  assert.equal(noGrowthOrNews.verdict, "not_enough_data");

  // Coverage 59 -> not_enough_data; coverage 60 -> has total
  const cov59 = judge(
    {
      groups: allGroups(80, { price: null, business: null, analysts: null, industry: null, economy: null }),
      risk: lowRiskOk,
      redFlags: [],
      objections: [],
    },
    { hold: "medium", risk: "high" }
  );
  // record 15 + growth 25 + technicals 15 + news 10 = 65 of 95
  near(cov59.coverage, (65 / 95) * 100, 1e-6);
  assert.equal(cov59.verdict, "wait"); // thin evidence (<70)

  const under60 = judge(
    {
      groups: allGroups(80, { price: null, business: null, technicals: null, industry: null, economy: null }),
      risk: lowRiskOk,
      redFlags: [],
      objections: [],
    },
    { hold: "medium", risk: "high" }
  );
  // record 15 + growth 25 + news 10 + analysts 5 = 55 of 95
  near(under60.coverage, (55 / 95) * 100, 1e-6);
  assert.equal(under60.verdict, "not_enough_data");
});

test("judge rounds total DOWN so shown total never contradicts verdict", () => {
  // Exact 64.9 -> displayed as 64, verdict Wait (not 65!)
  const w = judge(
    { groups: allGroups(64.9), risk: lowRiskOk, redFlags: [], objections: [] },
    { hold: "medium", risk: "high" }
  );
  assert.equal(w.total, 64);
  assert.equal(w.verdict, "wait");

  const t = judge(
    { groups: allGroups(65), risk: lowRiskOk, redFlags: [], objections: [] },
    { hold: "medium", risk: "high" }
  );
  assert.equal(t.total, 65);
  assert.equal(t.verdict, "top_pick");

  // Exact 49.9 -> displayed as 49, verdict Skip
  const s = judge(
    { groups: allGroups(49.9), risk: lowRiskOk, redFlags: [], objections: [] },
    { hold: "medium", risk: "high" }
  );
  assert.equal(s.total, 49);
  assert.equal(s.verdict, "skip");

  const w50 = judge(
    { groups: allGroups(50), risk: lowRiskOk, redFlags: [], objections: [] },
    { hold: "medium", risk: "high" }
  );
  assert.equal(w50.total, 50);
  assert.equal(w50.verdict, "wait");
});

test("red flag beats a high total; technicals, severity-3 objection, and thin evidence turn top pick to wait", () => {
  const flagged = judge(
    {
      groups: allGroups(90),
      risk: lowRiskOk,
      redFlags: [{ type: "fraud_action", detail: "Investigation.", sourceIds: ["s1"] }],
      objections: [],
    },
    { hold: "medium", risk: "high" }
  );
  assert.equal(flagged.verdict, "skip");
  assert.equal(flagged.total, 90);

  // Weak technicals (<45 vs 45)
  const weakTech = judge(
    { groups: allGroups(80, { technicals: 44.9 }), risk: lowRiskOk, redFlags: [], objections: [] },
    { hold: "medium", risk: "high" }
  );
  assert.equal(weakTech.verdict, "wait");

  const okTech = judge(
    { groups: allGroups(80, { technicals: 45 }), risk: lowRiskOk, redFlags: [], objections: [] },
    { hold: "medium", risk: "high" }
  );
  assert.equal(okTech.verdict, "top_pick");

  // Holding "long": weak or unscored technicals do NOT cause Wait
  const longWeak = judge(
    { groups: allGroups(80, { technicals: 10 }), risk: lowRiskOk, redFlags: [], objections: [] },
    { hold: "long", risk: "high" }
  );
  assert.equal(longWeak.verdict, "top_pick");

  const longNull = judge(
    { groups: allGroups(80, { technicals: null }), risk: lowRiskOk, redFlags: [], objections: [] },
    { hold: "long", risk: "high" }
  );
  assert.equal(longNull.verdict, "top_pick");

  // Severity-3 objection -> Wait; severity-2 -> Top pick
  const sev3 = judge(
    {
      groups: allGroups(80),
      risk: lowRiskOk,
      redFlags: [],
      objections: [{ id: "o1", severity: 3, questionId: null, text: "Big risk.", sourceIds: ["s1"] }],
    },
    { hold: "medium", risk: "high" }
  );
  assert.equal(sev3.verdict, "wait");

  const sev2 = judge(
    {
      groups: allGroups(80),
      risk: lowRiskOk,
      redFlags: [],
      objections: [{ id: "o1", severity: 2, questionId: null, text: "Moderate risk.", sourceIds: ["s1"] }],
    },
    { hold: "medium", risk: "high" }
  );
  assert.equal(sev2.verdict, "top_pick");
});

test("evidence strength boundaries are 85 (strong) and 70 (partial)", () => {
  const strong = judge(
    { groups: allGroups(80, { analysts: null, economy: null }), risk: lowRiskOk, redFlags: [], objections: [] },
    { hold: "medium", risk: "high" }
  );
  near(strong.coverage, (90 / 95) * 100, 1e-6);
  assert.equal(strong.evidence, "strong");

  const partial = judge(
    { groups: allGroups(80, { analysts: null, economy: null, price: null }), risk: lowRiskOk, redFlags: [], objections: [] },
    { hold: "medium", risk: "high" }
  );
  near(partial.coverage, (80 / 95) * 100, 1e-6);
  assert.equal(partial.evidence, "partial");

  const exact70 = judge(
    { groups: allGroups(80, { business: null, price: null, analysts: null }), risk: lowRiskOk, redFlags: [], objections: [] },
    { hold: "medium", risk: "high" }
  );
  near(exact70.coverage, (70 / 95) * 100, 1e-6);
  assert.equal(exact70.evidence, "partial");
});

test("a serious open objection marks the answer it disputes and lowers the total, once", () => {
  const item = (id: string, score: number) => ({ id, label: id, score, text: "" });
  const groups = allGroups(80).map((g) => (g.id === "news" ? { ...g, score: 75, items: [item("latest_results", 2), item("news_flow", 1), item("current_driver", 1), item("clean_record", 0)] } : g));
  const o = (severity: 1 | 2 | 3, questionId: string | null) => ({ id: "o", severity, questionId, text: "A tax notice.", sourceIds: ["s1"] });
  const of = (...objections: ReturnType<typeof o>[]) => judge({ groups, risk: lowRiskOk, redFlags: [], objections }, { hold: "medium", risk: "high" });

  // News is 10 of 95 points and rests on the results and the driver alone: 87.5, so 80.8 in all, less 10.
  assert.deepEqual([of().total, of().deduction], [80, 0]);
  assert.deepEqual([of(o(3, "clean_record")).total, of(o(3, "clean_record")).deduction], [70, 10]);
  assert.equal(of(o(3, "clean_record"), o(3, "clean_record")).total, 70, "two objections on one matter count once");
  assert.equal(of(o(3, null)).total, 80, "the AI calls many things serious; only conduct moves points");
  assert.equal(of(o(3, "current_driver")).total, 80);
  assert.equal(of(o(2, "clean_record")).total, 80, "a lesser objection is shown, not scored");
  assert.equal(of(o(3, "clean_record")).verdict, "wait");

  const once = withObjections(groups, [o(3, "clean_record")]);
  assert.deepEqual(withObjections(once, [o(3, "clean_record")]), once);
  assert.match(once.find((g) => g.id === "news")!.items[3].text, /serious matter/i);
  assert.equal(groups.find((g) => g.id === "news")!.items[3].score, 0, "the saved groups are not changed");
});

test("an open allegation lowers the score and blocks a top pick, but does not force a skip", () => {
  const item = (id: string, score: number) => ({ id, label: id, score, text: "" });
  const groups = allGroups(80).map((g) => (g.id === "news" ? { ...g, score: 75, items: [item("latest_results", 2), item("news_flow", 1), item("current_driver", 1), item("clean_record", 0)] } : g));
  const flag = (stage?: "alleged" | "found") => ({ type: "fraud_action" as const, detail: "A notice.", sourceIds: ["s1"], stage });
  const grave = { id: "o", severity: 3 as const, questionId: "clean_record", text: "A notice.", sourceIds: ["s1"] };
  const of = (redFlags: ReturnType<typeof flag>[], objections: (typeof grave)[] = []) => judge({ groups, risk: lowRiskOk, redFlags, objections }, { hold: "medium", risk: "high" });

  const alleged = of([flag("alleged")]);
  assert.deepEqual([alleged.total, alleged.deduction, alleged.verdict], [70, 10, "wait"]);
  assert.match(alleged.reason, /allegation/i);
  assert.equal(of([flag("alleged")], [grave]).total, 70, "the flag and the objection are one matter, counted once");
  assert.equal(of([flag("found")]).verdict, "skip");
  assert.equal(of([flag()]).verdict, "skip", "reports saved before stages keep the strict rule");
  assert.match(of([flag("alleged"), { ...flag("found"), type: "auditor" as never }]).reason, /auditor/, "a finding decides even when an allegation comes first");
});

test("evidence is held down by missing documents and blank key questions, however much was scored", () => {
  const keys = ["cash_backed", "management_delivery", "governance", "clean_record"];
  const doc = (kind: string, status: "used" | "unreadable" = "used") => ({ kind, title: kind, period: null, status });
  const answers = (blank: string[] = []) => keys.map((questionId) => ({ questionId, score: blank.includes(questionId) ? null : (1 as const), reason: "", sourceIds: ["s1"] }));
  const of = (documents: ReturnType<typeof doc>[], blank: string[] = []) =>
    judge({ groups: allGroups(80), risk: lowRiskOk, redFlags: [], objections: [], research: { documents, answers: answers(blank) } }, { hold: "medium", risk: "high" });

  const full = of([doc("annual_report")]);
  assert.deepEqual([full.evidence, full.evidenceNote, full.verdict], ["strong", null, "top_pick"]);

  // A paid run read only web pages and was still called strong.
  const web = of([doc("transcript", "unreadable"), doc("shareholding")]);
  assert.deepEqual([web.evidence, web.verdict, web.total], ["thin", "wait", 80]);
  assert.match(web.evidenceNote ?? "", /none of the company's own reports/i);

  const call = of([doc("transcript")]);
  assert.equal(call.evidence, "partial");
  assert.match(call.evidenceNote ?? "", /annual report/);

  const blank = of([doc("annual_report")], ["cash_backed", "governance"]);
  assert.equal(blank.evidence, "partial");
  assert.match(blank.evidenceNote ?? "", /cash.*governance/);
});

test("risk rules fire on low/medium thresholds, skip financials for debt, and ignore missing figures", () => {
  // Low risk: marketCap < 20,000 Cr
  assert.equal(
    judge({ groups: allGroups(80), risk: { ...lowRiskOk, marketCap: 19_999 * 1e7 }, redFlags: [], objections: [] }, { hold: "medium", risk: "low" }).verdict,
    "wait"
  );
  assert.equal(
    judge({ groups: allGroups(80), risk: { ...lowRiskOk, marketCap: 20_000 * 1e7 }, redFlags: [], objections: [] }, { hold: "medium", risk: "low" }).verdict,
    "top_pick"
  );
  // Low risk: beta > 1.2
  assert.equal(
    judge({ groups: allGroups(80), risk: { ...lowRiskOk, beta: 1.21 }, redFlags: [], objections: [] }, { hold: "medium", risk: "low" }).verdict,
    "wait"
  );
  assert.equal(
    judge({ groups: allGroups(80), risk: { ...lowRiskOk, beta: 1.2 }, redFlags: [], objections: [] }, { hold: "medium", risk: "low" }).verdict,
    "top_pick"
  );
  // Low risk: debtToEquity > 100 for non-financial only
  assert.equal(
    judge({ groups: allGroups(80), risk: { ...lowRiskOk, debtToEquity: 101 }, redFlags: [], objections: [] }, { hold: "medium", risk: "low" }).verdict,
    "wait"
  );
  assert.equal(
    judge({ groups: allGroups(80), risk: { ...lowRiskOk, debtToEquity: 100 }, redFlags: [], objections: [] }, { hold: "medium", risk: "low" }).verdict,
    "top_pick"
  );
  assert.equal(
    judge({ groups: allGroups(80), risk: { ...lowRiskOk, debtToEquity: 500, financial: true }, redFlags: [], objections: [] }, { hold: "medium", risk: "low" }).verdict,
    "top_pick"
  );
  // Missing risk figures do NOT fire
  assert.equal(
    judge({ groups: allGroups(80), risk: { marketCap: null, beta: null, debtToEquity: null, financial: false }, redFlags: [], objections: [] }, { hold: "medium", risk: "low" }).verdict,
    "top_pick"
  );
  // Medium risk: beta > 1.6 only
  assert.equal(
    judge({ groups: allGroups(80), risk: { ...lowRiskOk, marketCap: 100, debtToEquity: 500, beta: 1.6 }, redFlags: [], objections: [] }, { hold: "medium", risk: "medium" }).verdict,
    "top_pick"
  );
  assert.equal(
    judge({ groups: allGroups(80), risk: { ...lowRiskOk, beta: 1.61 }, redFlags: [], objections: [] }, { hold: "medium", risk: "medium" }).verdict,
    "wait"
  );
  // High risk changes nothing
  assert.equal(
    judge({ groups: allGroups(80), risk: { marketCap: 100, beta: 3, betaIndex: "nifty", debtToEquity: 900, financial: false }, redFlags: [], objections: [] }, { hold: "medium", risk: "high" }).verdict,
    "top_pick"
  );
});

test("a score that is exactly on a line stays on it, whatever the weights", () => {
  for (const hold of ["short", "medium", "long"] as const) {
    for (const [score, verdict] of [[50, "wait"], [65, "top_pick"]] as const) {
      for (const left of [null, ...GROUPS.map((g) => g.id)]) {
        if (left === "record" || left === "technicals") continue;
        const groups = GROUPS.map((g) => ({ id: g.id, score: g.id === left ? null : score, items: [] }));
        const result = judge({ groups, risk: { marketCap: null, beta: null, debtToEquity: null, financial: false }, redFlags: [], objections: [] }, { hold, risk: "high" });
        if (result.verdict === "not_enough_data" || result.evidence === "thin") continue;
        assert.deepEqual([result.total, result.verdict], [score, verdict], `${hold} without ${left}`);
      }
    }
  }
});

test("a report made when crowd mood was asked scores the same without it", () => {
  const old = [...allGroups(72), { id: "crowd", score: null, items: [] } as unknown as GroupScore];
  const options = { hold: "medium", risk: "high" } as const;
  const judged = judge({ groups: old, risk: lowRiskOk, redFlags: [], objections: [] }, options);
  assert.equal(judged.total, 72);
  near(judged.coverage, 100, 1e-6);
});

test("only what the research answers reliably is counted; the rest is shown as less certain", () => {
  const counted = ["latest_results", "guidance", "competition", "order_book", "current_driver"];
  for (const id of counted) assert.equal(isCounted(id), true, id);
  for (const id of ["cash_backed", "governance", "clean_record", "news_flow", "vision", "world", "demand"]) assert.equal(isCounted(id), false, id);
  assert.equal(isCounted("cash_backed", ["cash_backed"]), true, "worked out by code from the accounts");

  const item = (id: string, score: number | null) => ({ id, label: id, score, text: "" });
  const saved: GroupScore[] = [
    { id: "record", score: 100, items: [item("roe", 2)] },
    { id: "business", score: 50, items: [item("cash_backed", 2), item("governance", -2)] },
    { id: "growth", score: 50, items: [item("order_book", 2), item("guidance", null), item("vision", -2)] },
    { id: "economy", score: 100, items: [item("world", 2)] },
  ];
  const by = (codes?: string[]) => Object.fromEntries(forScoring(saved, codes).map((g) => [g.id, g.score]));
  assert.deepEqual(by(["cash_backed"]), { record: 100, business: 100, growth: 100, economy: null });
  assert.equal(by().business, null, "a cash answer the AI gave is not counted");
  assert.deepEqual(forScoring(saved)[2].items.map((i) => i.counted), [true, true, false]);
  assert.equal(forScoring(saved)[0].items[0].counted, undefined, "figures worked out by code are always counted");
  assert.equal(saved[2].score, 50, "the saved groups are not changed");
});

test("answers that are not counted cannot move the total", () => {
  const item = (id: string, score: number) => ({ id, label: id, score, text: "" });
  const total = (vision: number) => judge(
    { groups: allGroups(70).map((g) => (g.id === "growth" ? { ...g, items: [item("order_book", 1), item("vision", vision)] } : g)), risk: lowRiskOk, redFlags: [], objections: [] },
    { hold: "medium", risk: "medium" }
  ).total;
  assert.equal(total(2), total(-2));
});

const settings = (risk: "low" | "medium" | "high") => ({ hold: "medium", risk }) as const;
const withRisk = (risk: RiskFacts, score = 80) => ({ groups: allGroups(score), risk, redFlags: [], objections: [] });

test("the risk setting works on volatility against the Nifty, and ignores Yahoo's figure in older reports", () => {
  // IIFL Finance: 1.55 against the Nifty, 0.334 at Yahoo.
  const iifl = { ...lowRiskOk, beta: 1.55 };
  assert.equal(judge(withRisk(iifl), settings("low")).verdict, "wait");
  assert.equal(judge(withRisk(iifl), settings("medium")).verdict, "top_pick");
  const older: RiskFacts = { marketCap: iifl.marketCap, beta: 3, debtToEquity: 40, financial: false };
  assert.equal(judge(withRisk(older), settings("low")).verdict, "top_pick");
});

test("a limit that could not be checked is said out loud", () => {
  assert.equal(judge(withRisk(lowRiskOk), settings("low")).riskNote, null);
  const unknown: RiskFacts = { marketCap: null, beta: null, betaIndex: "nifty", debtToEquity: null, financial: false };
  assert.match(judge(withRisk(unknown), settings("low")).riskNote!, /low-risk limit: how much its share swings, its size, its debt\./);
  assert.match(judge(withRisk(unknown), settings("medium")).riskNote!, /medium-risk limit: how much its share swings\./);
  assert.equal(judge(withRisk(unknown), settings("high")).riskNote, null);
  assert.doesNotMatch(judge(withRisk({ ...unknown, financial: true }), settings("low")).riskNote!, /debt/);
});

test("a close call is a score that 3 points would turn into another verdict", () => {
  const at = (score: number, over = {}) => judge({ ...withRisk(lowRiskOk, score), ...over }, settings("medium")).closeTo;
  assert.equal(at(61.9), null);
  assert.equal(at(62), "top_pick");
  assert.equal(at(67.9), "wait");
  assert.equal(at(68), null);
  assert.equal(at(47), "wait");
  assert.equal(at(52.9), "skip");
  assert.equal(at(53), null);
  // Crossing the line changes nothing when something else decides.
  assert.equal(at(64, { groups: allGroups(64, { technicals: 30 }) }), null);
  assert.equal(at(64, { redFlags: [{ type: "auditor", detail: "", sourceIds: [], stage: "found" }] }), null);
});
