# Sentiment Page Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the Sentiment tool page so the verdict leads with a dial, area tiles, reason cards and a timeline.

**Architecture:** Pure helpers in `lib/sentiment/view.ts` (tested with the Node test runner) decide every number,
angle and sentence; React components in `components/sentiment/` only draw them. Dials are plain SVG coloured with
the existing `gain`/`loss` tokens. No new dependency.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind v4, node:test via tsx.

**Spec:** `docs/superpowers/specs/2026-12-13-sentiment-page-redesign-design.md`

## Global Constraints

- Only the Sentiment page and its components change; scoring, data and other pages do not.
- No new chart library; dials are plain SVG.
- Colour never carries meaning alone: every green/red value shows a + or - sign or a word.
- Motion is off when `prefers-reduced-motion: reduce`; motion never hides content.
- Works in dark and light mode and at 390px width with no sideways scrolling.
- Verdict bands: Strong bearish <= -50, Bearish -49..-15, Neutral -14..+14, Bullish +15..+49, Strong bullish >= +50.

## Review Focus

1. Report with no score (Not enough data): the dial shows no needle and the "no score" sentence; nothing crashes.
2. Old report without `questionPlan`/`profile`/`trimmedByReview`: page renders as before.
3. Score at the ends (-100, +100) and beyond: needle stays on the dial.
4. A report with only one scored area: the summary sentence does not name the same area as lifting and holding back.
5. Reduced motion: numbers show their final value immediately.

---

### Task 1: View helpers for the dial and the summary

**Files:** Modify `lib/sentiment/view.ts`; Test `lib/sentiment/view.test.ts`

**Interfaces — Produces:**
- `dialAngle(score: number): number` — degrees from -90 (score -100) to +90 (score +100), clamped.
- `DIAL_BANDS: { label: string; from: number; to: number; tone: -2 | -1 | 0 | 1 | 2 }[]` — the five verdict bands.
- `summaryLine(pillars: PillarResult[]): string | null` — from `scoreBreakdown`: "Lifted most by <area>; held back
  most by <area>." Area names lower-case. If every area adds points >= 0, the second half reads "nothing pulled it
  down much"; if all are <= 0, "Pulled down most by <area>; nothing lifted it much."; one scored area or none: null.

- [ ] **Step 1: Write the failing tests**

```ts
test("the dial runs from -90 to +90 degrees and clamps", () => {
  assert.equal(dialAngle(-100), -90); assert.equal(dialAngle(0), 0); assert.equal(dialAngle(29), 26.1);
  assert.equal(dialAngle(250), 90); assert.equal(dialAngle(-250), -90);
});
test("dial bands follow the verdict ranges", () => {
  assert.deepEqual(DIAL_BANDS.map((b) => [b.from, b.to]), [[-100, -50], [-50, -15], [-15, 15], [15, 50], [50, 100]]);
});
test("the summary names the area that lifted and the one that held back", () => {
  const p = [pillar("macro", 50), pillar("edge", -20), pillar("execution", 29), pillar("reality", 30)];
  assert.equal(summaryLine(p), "Lifted most by macro and policy; held back most by competitive edge.");
});
test("the summary with nothing negative says so", () => {
  assert.equal(summaryLine([pillar("macro", 50), pillar("edge", 14), pillar("execution", 29), pillar("reality", 30)]),
    "Lifted most by macro and policy; nothing pulled it down much.");
});
test("no summary with one scored area or none", () => {
  assert.equal(summaryLine([pillar("macro", 50)]), null); assert.equal(summaryLine([]), null);
});
```

- [ ] **Step 2: Run** `npm test` — Expected: the five new tests FAIL (not exported).
- [ ] **Step 3: Implement** the three exports in `lib/sentiment/view.ts` (use `scoreBreakdown` points; ties go to the first area).
- [ ] **Step 4: Run** `npm test` — Expected: all pass.
- [ ] **Step 5: Commit** `feat: dial and summary helpers for the sentiment page`

### Task 2: Verdict hero (dial, badge, summary, area tiles)

**Files:** Create `components/sentiment/dial.tsx`, `components/sentiment/verdict-hero.tsx`, `components/sentiment/count-up.tsx`;
Modify `components/sentiment/walkthrough.tsx` (replace the thin verdict box with `VerdictHero`).

**Interfaces — Consumes:** Task 1. **Produces:** `<Dial score={number|null} size="lg"|"sm" />`,
`<VerdictHero report={Report} />`, `<CountUp value={number} signed?: boolean />`.

- [ ] **Step 1:** `Dial`: SVG half circle, five band arcs (loss strong/soft, muted, gain soft/strong) with 2px gaps,
  needle rotated by `dialAngle`, no needle when score is null; `role="img"` with an aria-label giving score and verdict.
- [ ] **Step 2:** `CountUp`: counts from 0 to value over ~700ms with requestAnimationFrame; shows the final value at
  once when `matchMedia("(prefers-reduced-motion: reduce)")` matches; renders `signed()` when `signed`.
- [ ] **Step 3:** `VerdictHero`: large dial, verdict word in big type with the gain/loss gradient background,
  `CountUp` score with "on a scale from −100 to +100", confidence badge, `summaryLine`, the existing
  financials-only and out-of-date notes, then four area tiles from `scoreBreakdown` (small dial, area score, weight,
  signed points). Not-enough-data: dial without needle and the existing "fewer than half" sentence.
- [ ] **Step 4: Verify** `npx tsc --noEmit` and `npx eslint components/sentiment` clean; open
  `/sentiment?symbol=E2E.NS` in the browser: needle at +29 inside the Bullish band, tiles add to +29.
- [ ] **Step 5: Commit** `feat: verdict hero with dial and area tiles`

### Task 3: Reason cards, timeline steps and recent tiles

**Files:** Modify `components/sentiment/verdict-step.tsx`, `components/sentiment/parts.tsx`,
`components/sentiment/step-list.tsx`, `components/sentiment/walkthrough.tsx`, `components/sentiment/sentiment-view.tsx`.

- [ ] **Step 1:** Reasons "For"/"Against" become cards side by side (stacked on phones): each reason with a signed
  score chip (`+2`, `−1`) in gain/loss colours, the reason, and source links.
- [ ] **Step 2:** `Step` gets a timeline rail: a numbered node on a vertical line at the left of each section.
  `StepList` with `linked` highlights the step whose section is in view (IntersectionObserver), and keeps live-run
  states as now (working spins, done checks).
- [ ] **Step 3:** Recent analyses become a grid of tiles: company name, symbol, small `Dial`, verdict word, signed
  score, date.
- [ ] **Step 4: Verify** `npm test`, `npx tsc --noEmit`, `npx eslint components/sentiment lib/sentiment`, `npm run build`;
  browser checks at desktop and a 390px frame, dark and light: E2E report, a Not-enough-data view, the recent list.
- [ ] **Step 5: Commit** `feat: reason cards, timeline steps and recent tiles`
