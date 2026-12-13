# Valuation Lenses Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a weighted Valuation area that judges the price through Graham, Lynch, Buffett, growth-investor and own-history lenses, plus two AI judgment questions, shown in a new "Is the price right?" step.

**Architecture:** The question catalogue in `lib/sentiment/questions.ts` gains a `valuation` pillar and a list of
code-answered ids, exported to `agents/sentiment/sentiment_agent/questions.json`. `lib/sentiment/numbers.ts` scores
each lens from Yahoo figures fetched in `fetch-numbers.ts`. The Python agent sends the two AI questions to a fifth
specialist. The page adds one step and keeps old reports on their old weights.

**Tech Stack:** Next.js 16, TypeScript, node:test via tsx; Python 3.13, LangChain/Deep Agents, pytest.

**Spec:** `docs/superpowers/specs/2026-12-13-sentiment-valuation-lenses-design.md`

## Global Constraints

- Weights: macro 15, edge 25, execution 25, reality 15 (label "Financial health"), valuation 20; total 100.
- The pillar id `reality` stays (old reports use it); only its label and weight change.
- A lens with missing or meaningless inputs returns score null with a reason saying why it does not apply.
- Yahoo units: `roe`, `dividendYield`, `earningsGrowth` are fractions (0.15 = 15%); `debtToEquity` is percent (45 = 0.45x).
- Bond yield 7%; cost of equity 13%; Lynch growth capped at 50%.
- `QUESTIONS_VERSION` becomes 3 so saved profiles and question plans rebuild.
- No paid AI run without asking the user; tests use fakes.

## Review Focus

1. Loss-making company (negative EPS, negative P/E): graham_value, lynch_value and own_history say "doesn't apply".
2. Old report (pillars without `valuation`): breakdown uses 20/30/30/20 and still adds up to its score.
3. Lender: owner_yield is not asked; pb_value is asked and scored by code, not sent to the AI.
4. Fewer than 3 analysts or fewer than 3 past years: growth_upside / own_history do not apply.
5. A run where the valuation specialist fails to report: the run fails cleanly like any other specialist.

---

### Task 1: Catalogue, weights and question export

**Files:** Modify `lib/sentiment/questions.ts`, `lib/sentiment/types.ts` (PillarId), `scripts/export-questions.ts`,
`agents/sentiment/sentiment_agent/questions.json` (regenerated); Test `lib/sentiment/questions.test.ts`, `lib/sentiment/score.test.ts`.

**Produces:** `PillarId` includes `"valuation"`; `PILLARS` (5 entries, weights above); `BY_CODE: Set<string>` = reality core
ids + valuation lens ids + `pb_value`; `QUESTIONS_VERSION = 3`; questions.json gains `"byCode": string[]`.
Valuation core questions, in order: valuation (moved from reality), graham_value, lynch_value, buffett_quality,
owner_yield, growth_upside, own_history, premium_justified, margin_of_safety. Lender pack adds
`["pb_value","valuation","Is the price-to-book fair for its return on equity?"]` and switches off `owner_yield` too.

- [ ] **Step 1: Tests** — in questions.test: `PILLARS` weights sum 100 and equal `{macro:15,edge:25,execution:25,reality:15,valuation:20}`;
  the valuation pillar has the 9 ids in order; `BY_CODE` has every reality and lens id and not premium_justified /
  margin_of_safety; lender switchesOff is `["revenue_growth","cash_conversion","debt_level","owner_yield"]` and adds pb_value.
  In score.test update "27 questions" to 35 and the worked example to the new weights (recompute expected values).
- [ ] **Step 2:** `npm test` — Expected: new assertions FAIL.
- [ ] **Step 3:** Implement; `npx tsx scripts/export-questions.ts` regenerates questions.json with `byCode`.
- [ ] **Step 4:** `npm test` passes; `npx tsc --noEmit` clean.
- [ ] **Step 5: Commit** `feat: valuation area and lens questions in the catalogue`

### Task 2: Lens scoring from Yahoo figures

**Files:** Modify `lib/sentiment/numbers.ts`, `lib/sentiment/fetch-numbers.ts`; Test `lib/sentiment/numbers.test.ts`.

**Produces:** `NumbersInput` gains `priceToBook?`, `roe?`, `dividendYield?`, `targetMeanPrice?`, `pastPERatios: number[]`;
`pastPERatios(eps: {date: string; eps?: number}[], prices: {date: string; close: number}[]): number[]`
(close on or before each annual date / positive diluted EPS, last 5 years); `scoreNumbers` returns answers for
graham_value, lynch_value, buffett_quality, owner_yield, growth_upside, own_history, pb_value with the spec's bands.
EPS = price / P/E, book value per share = price / P/B.

- [ ] **Step 1: Tests**, one per lens: each band edge from the spec (e.g. graham ratio 0.7 → +2, 1.5 → 0, 2.6 → -2);
  null with a "does not apply" reason for: P/E <= 0 (graham, lynch, own_history), P/B <= 0, ROE missing,
  FCF or market cap missing, analystCount < 3, fewer than 3 past P/Es; buffett one step lower at debtToEquity 150;
  lynch growth capped at 50%; pastPERatios picks the close on or before each date and skips non-positive EPS.
- [ ] **Step 2:** `npm test` — Expected: FAIL.
- [ ] **Step 3:** Implement; fetch-numbers fills the new fields from `getFinancialRatios`, annual `getIncomeStatement`
  (`dilutedEps`) and `getPriceHistory(symbol, 5 * 365 + 30, exchange)`; a failure of either history call leaves
  `pastPERatios: []`.
- [ ] **Step 4:** `npm test` passes; `npm run analyze -- TCS --numbers-only` prints lens answers (free, saves a numbers-only report).
- [ ] **Step 5: Commit** `feat: Graham, Lynch, Buffett, growth and own-history lenses`

### Task 3: Agent sends the judgment questions to a valuation specialist

**Files:** Modify `agents/sentiment/sentiment_agent/{questions.py,agent.py,prompts.py}`; Test `agents/sentiment/tests/test_questions.py`, `test_agent.py`.

**Produces:** `researched()` skips every id in `catalog["byCode"]`, keeps pack adds of pillar reality in "financials",
and puts AI questions of pillar valuation in group "valuation"; `load_questions()` skips byCode ids;
`FOCUS["valuation"]` (judge price vs value from the Yahoo figures given, search only for what they lack);
`STEPS["valuation"] = "valuation"`.

- [ ] **Step 1: Tests** — researched() on the core list gives groups macro, edge, execution, valuation, where valuation =
  [premium_justified, margin_of_safety]; with the lender pack pb_value is in no group; a scripted run's lead
  delegates to five specialists and premium_justified appears in the answers.
- [ ] **Step 2:** pytest — Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `agents/sentiment/.venv/Scripts/python -m pytest -q agents/sentiment/tests` all pass.
- [ ] **Step 5: Commit** `feat: valuation specialist for the judgment questions`

### Task 4: "Is the price right?" step and old-report weights

**Files:** Modify `lib/sentiment/progress.ts` (STEP_IDS adds "valuation" before "verdict"), `lib/sentiment/view.ts`,
`components/sentiment/{walkthrough,step-list,sentiment-view}.tsx`; Create `components/sentiment/valuation-step.tsx`;
Test `lib/sentiment/view.test.ts`.

**Produces:** `weightOf(pillars: PillarResult[], id: PillarId): number` (old weights 20/30/30/20 when no pillar is
`valuation`), used by `contributions`/`scoreBreakdown`; `lensWord(score: AnswerScore | null): "Attractive" | "Fair" | "Expensive" | "Doesn't apply"`;
`LENS_NAME: Record<string,string>` (graham_value → "Graham", lynch_value → "Lynch", buffett_quality → "Buffett: quality",
owner_yield → "Buffett: cash return", growth_upside → "Growth investor", own_history → "Its own past",
valuation → "Against similar companies", pb_value → "Price to book").

- [ ] **Step 1: Tests** — old-report breakdown with E2E's pillars still gives 10/4/9/6 = 29; a new report with five
  pillars uses 15/25/25/15/20; lensWord(2)="Attractive", (0)="Fair", (-1)="Expensive", (null)="Doesn't apply".
- [ ] **Step 2:** `npm test` — Expected: FAIL.
- [ ] **Step 3:** Implement; ValuationStep shows the area dial, one row per lens (name, word chip, reason, score bar)
  and the two AI answers with sources; old reports without a valuation area show "Not part of this report."
- [ ] **Step 4:** `npm test`, tsc, eslint, `npm run build`; browser: E2E (old report) still adds to +29; numbers-only TCS shows lenses.
- [ ] **Step 5: Commit** `feat: Is the price right? step`
