# Valuation, Run Filters and Score Metric Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Say beside every verdict whether the share is over or underpriced and by how much, compare it with its industry's top companies, filter past runs, and screen by confidence score and fair price gap.

**Architecture:** `prepareCompany` collects free figures; pure code turns them into up to four viewpoint prices, which are saved with the report. The label, gap and wording are worked out when shown. Recent runs are filtered in the page from the link. The screener joins each company's latest report onto the snapshot when read. A last Haiku step explains the valuation and cannot change it.

**Tech Stack:** Next.js 16 (read `node_modules/next/dist/docs/` first), Prisma 7, SWR, node:test, Python with LangChain and pytest.

**Spec:** `docs/superpowers/specs/2026-12-25-valuation-and-score-filters-design.md`

## Global Constraints

- Limit for over or underpriced: a gap of at least 25%, with more than half the viewpoints on that side. Fewer than two viewpoints is "Can't tell".
- Required return 13%, long-term growth 6%, starting growth held between 3% and 20%, 10 years.
- Weights and cut-offs in `score.ts` do not change. Scores may move only because of the two data fixes in Task 1.
- The AI never sets or changes a number. Haiku only.
- No paid run in this plan. A paid run needs the user's own yes. Never press "Start research".
- Free sample runs use companies of one industry.
- A label is always a word, never colour alone. No buy or sell wording. A possible gain is always worded "If the price reached it".
- Reports, and anything read from them, are served only when `mayRun(request, "GET")` allows it.
- Do not merge, commit or push unless the user has said so. If they have allowed commits, each task ends with one ending `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- The look of the filters and valuation belongs to the user's design session; build them plain first.

## Review Focus

1. A report saved before this change has no valuation: it shows "Can't tell", never an error (Task 2, Task 4).
2. Losses, negative book value or a company with more debt than value: no estimate from that measure, never a negative price (Task 2, Task 3).
3. An industry with fewer than 3 other companies: no top companies viewpoint, and a line saying so (Task 3).
4. A link with an unknown industry, or a filter that matches nothing: "No runs match" with "Clear filters" (Task 5).
5. The same company in two runs: the screener uses only the newest report, even if the older one scored higher (Task 6).

---

## Phase 1: valuation beside every verdict

### Task 1: Correct the two data faults

**Files:** Merge from the worktree `follow-note-references`: `lib/money.ts` and its callers (only that commit, not the branch's other work). Modify `lib/yfinance.ts` (balance sheet rows), `lib/sentiment/fetch-numbers.ts`, `lib/sentiment/numbers.ts`. Test `lib/sentiment/numbers.test.ts`.

**Interfaces:**
- Consumes: `statementRate`, `latestYearProfit`, `toCrore` from `lib/money.ts`; `CompanyFigures.statementRate`.
- Produces: balance sheet rows gain `sharesOutstanding?: number` (`ordinarySharesNumber`, else `shareIssued`); `yearlyEps(statements, balance, { sharesNow, rate }): { date: string; eps?: number }[]` in `numbers.ts`.

- [ ] **Step 1:** With the user's yes, bring in the merge. Check that "Rs. in millions" now converts. Run `npm test`. Expected: all pass.
- [ ] **Step 2: Write the failing tests** for `yearlyEps`: profit 300 with 30 shares that year and 44 now gives 10; a year with no share count uses today's; a reported EPS wins over both; rate 93 multiplies the result.
- [ ] **Step 3:** Run them, implement, run again. `history()` uses `yearlyEps`.
- [ ] **Step 4:** Print old and new past P/E, price score, total and verdict for the 11 companies, without saving. Expected: Coforge's usual P/E near 38, HCL Tech's between 20 and 27, Infosys unchanged. Show the user this table before going on.

### Task 2: The four viewpoints and the label

**Files:** Create `lib/picks/valuation.ts`, `lib/picks/valuation.test.ts`, `lib/picks/fair-price.ts`, `lib/picks/fair-price.test.ts`. Modify `lib/picks/score-types.ts`.

**Interfaces, in `score-types.ts`:**
- `ViewId = "industry" | "leaders" | "past" | "business"`
- `View { id: ViewId; price: number; basis: string }` (`basis` is one plain sentence with the figures used)
- `Leader { symbol: string; name: string; forwardPe: number | null; evToEbitda: number | null; gap: number | null }`
- `InvestorCheck { id: "graham" | "lynch" | "buffett"; pass: boolean | null; reason: string }`
- `ValuationFacts { price: number; pricedAt: string; views: View[]; leaders: Leader[]; checks: InvestorCheck[]; assumes: string | null; analystTarget: number | null; cashRange: { low: number; high: number } | null }`, and `Assessment.valuation?: ValuationFacts`

**In `valuation.ts` (client-safe):**
- `ValuationLabel = "underpriced" | "fair" | "overpriced" | "disagree" | "unknown"`, `VALUATION_LABELS`
- `Valuation { label: ValuationLabel; fair: number | null; low: number | null; high: number | null; gap: number | null; onlyPeers: boolean }`
- `valuation(facts: ValuationFacts | undefined): Valuation`
- `valuationSentence(facts: ValuationFacts | undefined): string`

**In `fair-price.ts` (pure):**
- `ownPast(eps: number | null, pastPe: number[]): number | null`
- `cashValue(input: { yearly: number[]; growth: number; required?: number }): number | null` (per share, oldest first)
- `growthAssumed(price: number, yearly: number[]): number | null`
- `bookValue(bookPerShare: number | null, roe: number | null): number | null`
- `investorChecks(input: NumbersInput): InvestorCheck[]`, reading `scoreNumbers`: Graham passes at 1 or more, Lynch at 0 or more, Buffett at 1 or more, null when not answered

- [ ] **Step 1: Write the failing tests.** `of(...prices)` gives views in the order industry, leaders, past, business at price 100:

```ts
label(of(130, 140, 150))          // "underpriced", fair 140, gap 0.4
label(of(125, 125))               // "underpriced": exactly 25% counts
label(of(124, 124))               // "fair"
label(of(70, 72, 90, 95))         // "fair": median 81, gap -19%
label(of(60, 65, 70, 140))        // "overpriced": 3 of 4 below, median 67.5
label(of(60, 98, 140))            // "disagree"
label(of(50, 60, 190, 200))       // "disagree": 2 of 4 is not most
label(of(130))                    // "unknown"
label(undefined)                  // "unknown"
valuation(of(130, 140)).onlyPeers // true
valuationSentence(of(132, 132))   // "Underpriced: fair price ₹132, now ₹100. If the price reached it, that would be a 32% gain, before dividends."
valuationSentence(of(80, 80)) at price 100 // fair, so no gain or fall is named
valuationSentence(of(50, 50))     // "Overpriced: ₹100 now, 100% above the fair price of ₹50. Reaching it would be a 50% fall."
ownPast(10, [20, 30, 40])         // 300
ownPast(10, [20, 30])             // null
ownPast(-2, [20, 30, 40])         // null
cashValue({ yearly: [5, -1, 6], growth: 0.1 }) // null
cashValue higher at required 0.12 than at 0.14
growthAssumed(cashValue({ yearly: [5, 5, 5], growth: 0.08 })!, [5, 5, 5]) // 0.08 within 0.001
bookValue(100, 0.2)               // 200
bookValue(100, 0.05)              // null
```

Use whatever spacing `formatINR` gives in the sentence tests.

- [ ] **Step 2:** Run both files. Expected: fail, modules missing.
- [ ] **Step 3:** Implement. Cash value: average of the last 3 years, grown for 10 years with growth easing in equal steps to 6%, then a final value at 6%, all discounted at `required`. Round gaps to 9 decimals before comparing.
- [ ] **Step 4:** Run again. Expected: all pass.

### Task 3: Compare with the industry and its top companies

**Files:** Create `lib/picks/peers.ts`, `lib/picks/peers.test.ts`. Modify `lib/picks/rank.ts` (optional weights argument).

**Interfaces:**
- `rankUniverse(rows: PeerFetchResult[], weights?: Record<PartId, number>): RankedRow[]`, defaulting to today's weights.
- `peerViews(symbol: string, rows: PeerFetchResult[]): { industry: View | null; leaders: View | null; top: Leader[] }`, prices for the company itself taken from its snapshot row so both sides of the comparison have one date.

- [ ] **Step 1: Write the failing tests:** default ranking is unchanged; a cheap but poor company is not among the leaders; the company is never its own leader; five at most; two others in the industry gives `leaders: null`; a company with no expected P/E uses its past one; a negative EV/EBITDA gives no estimate; debt larger than the implied value gives none rather than a negative price; a bank uses P/E and P/B; a symbol not in the rows gives both null; each leader's `gap` compares it with the other companies in the table, and with fewer than 3 others is null.
- [ ] **Step 2:** Run, implement with leader weights quality 35, growth 25, safety 15, value 0, run again.

### Task 4: Save it, fill in the 11 reports, show it

**Files:** Modify `lib/picks/prepare.ts`, `run.ts` (`Prepared.valuation: ValuationFacts`), `run-store.ts`, `winners.ts`, `recent.ts`, `components/picks/verdict-parts.tsx`, `winner-card.tsx`, `score-breakdown.tsx`, `recent-runs.tsx`. Create `components/picks/valuation-panel.tsx`, `scripts/fill-valuations.ts`. Test `recent.test.ts`, `run.test.ts` (its `Prepared` fixture).

**Interfaces:**
- Consumes: Tasks 1 to 3.
- Produces: `WinnerCard.valuation?: ValuationFacts`; `RecentCompany.result` gains `valuation: ValuationLabel` and `gap: number | null`; `ValuationPanel({ facts }: { facts: ValuationFacts | undefined })`.

- [ ] **Step 1:** Add to `recent.test.ts`: a card with underpriced facts gives that label and gap; a card without gives `"unknown"` and null. Run. Expected: fails.
- [ ] **Step 2:** Wire `prepareCompany`, `saveReport`, `cardsOf` and `recentRun`. For a loss-making company, `assumes` reads `To be worth today's price at its industry's usual P/E of 31.6, it would need to earn ₹X Cr a year. It lost ₹Y Cr last year.` Run `npm test`. Expected: all pass.
- [ ] **Step 3:** Recent runs shows the word and percentage (`Underpriced 32%`). The run page card shows `valuationSentence`. The report shows `ValuationPanel`: the sentence, "An estimate, not a forecast: the price may never get there.", each viewpoint with its basis, the top companies table, the three investor checks, what the price assumes, analysts' target, assumptions and the price date.
- [ ] **Step 4:** `scripts/fill-valuations.ts` adds only `assessment.valuation` to reports without one, using `prepareCompany` once per company; `--dry` prints without saving. Free Yahoo figures, no AI.
- [ ] **Step 5:** Run with `--dry` and check Coforge, ICICI Bank and Meesho by hand. Copy the current `PickReport` rows to a JSON file, then run it for real. Expected: 11 companies filled, no `score` or `verdict` column changed.
- [ ] **Step 6:** Count the labels over the 11. If more than 8 are the same label, stop and tell the user before going on.
- [ ] **Step 7:** Check in the browser: Recent runs, the run page and a report, desktop and 380 px.

**Try it:** `/ready-to-buy`, then open any report.

## Phase 2: filter Recent runs

### Task 5: Filters in the link

**Files:** Create `lib/picks/recent-filter.ts`, `lib/picks/recent-filter.test.ts`, `components/picks/recent-filters.tsx`. Modify `components/picks/recent-runs.tsx`, `lib/picks/recent.ts` (`RecentCompany.industry: string | null`).

**Interfaces:**
- Produces: `RecentFilter { industry: string | null; min: number | null; verdict: Verdict | null; valuation: ValuationLabel | null }`, `readFilter(params: URLSearchParams): RecentFilter`, `withFilter(params: URLSearchParams, filter: RecentFilter): string`, `filterRuns(runs: RecentRun[], filter: RecentFilter): RecentRun[]`.

Link names: `rind`, `rmin`, `rverdict`, `rval`. The page's own `ind` already means something else. `writeState` drops names it does not know, which is right: the list is hidden once a screen is entered.

- [ ] **Step 1: Write the failing tests:** only matching companies stay in a run; a run with none left is dropped; `min` 65 keeps 65 and drops 64 and companies with no result; two filters must both match; `rmin=abc`, `rmin=-5` and an unknown verdict read as null; `readFilter(withFilter(p, f))` gives back `f` and keeps other names in `p`; an unknown industry gives `[]`.
- [ ] **Step 2:** Run. Expected: fails. **Step 3:** Implement. **Step 4:** Run. Expected: passes.
- [ ] **Step 5:** Build four plain native `<select>`s with labels: Industry (from the loaded runs), Score (Any, 50+, 65+, 80+), Verdict, Valuation. They use `router.replace(..., { scroll: false })`. With a filter on, show every matching run instead of the first three. No match: "No runs match these filters." with a "Clear filters" button.
- [ ] **Step 6:** Check in the browser that a copied link opens the same view.
- [ ] **Step 7:** Send the design of the filters and valuation panel to the user's design session, naming the files it may change. Review what comes back with `npx tsc --noEmit`, eslint and the browser.

**Try it:** `/ready-to-buy?rind=Solar`.

## Phase 3: screener metrics

### Task 6: Confidence Score and Fair Price Gap

**Files:** Create `lib/picks/latest-scores.ts`, `lib/screener/report-metrics.test.ts`. Modify `lib/peer-columns.ts`, `lib/yfinance.ts` (`PeerMetrics`), `lib/screener/metrics.ts`, `lib/picks/universe.ts`, `app/api/companies/screen/route.ts`, `app/api/picks/funnel/route.ts`, `components/screener/reference-chips.tsx`, the screen results view.

**Interfaces:**
- `PeerMetrics` gains `confidenceScore?: number`, `fairPriceGap?: number` (fraction), `reportedAt?: string`.
- `peer-columns.ts` gains `REPORT_COLUMNS: PeerColumnDef[]`, kept out of `PEER_COLUMNS` because that list also writes the snapshot table and fills the Peers tab. New group "Our research". New format `"score"`, shown as a whole number. `getPeerColumn` and `resolvePeerColumns` look in both lists.
- `latest-scores.ts`: `newestFirst(rows)` (pure) and `latestScores(): Promise<Map<string, { confidenceScore?: number; fairPriceGap?: number; reportedAt: string }>>`, scored by today's rules at the standard settings; `withScores<T extends PeerMetrics>(rows: T[], scores): T[]`.

- [ ] **Step 1: Write the failing tests:** `compileScreen("Confidence Score > 65")` and `compileScreen("Fair Price Gap > 25")` succeed; score 65 fails and 66 passes the first; gap 0.32 passes the second; a report labelled "disagree" has no gap; a row with neither value fails both, and also fails `Confidence Score < 50`; with two reports the newer one's 52 wins over the older 81; `PEER_COLUMNS` has neither key.
- [ ] **Step 2:** Run. Expected: fails. **Step 3:** Implement. **Step 4:** Run `npm test`. Expected: all pass.
- [ ] **Step 5:** Both routes call `latestScores()` only when the query uses one of the two metrics and `mayRun(request, "GET")` allows it. Results show the metric columns and the report date. When the query uses them, say how many companies have been researched so far.
- [ ] **Step 6:** Run `npm run export:vocab` and look at its diff; keep it only if it adds just the two metrics.
- [ ] **Step 7:** Check in the browser at `/screens/new` and in the Ready to Buy screen box.

**Try it:** `Confidence Score > 65` at `/screens/new`.

## Phase 4: the explanation

### Task 7: The valuation subagent

**Files:** Create `agents/picks/picks_agent/value.py`, `agents/picks/tests/test_value.py`. Modify `contract.py`, `company.py`, `steps.py`, `lib/picks/{types,progress,run-view,prepare,run-store,valuation}.ts`, `components/picks/score-breakdown.tsx`, and the shared fixtures.

**Interfaces:**
- `CompanyInput.valuation` (optional): `{ label, fair, low, high, price, gap, views: [{ id, price, basis }], assumes }`, worked out by `prepareCompany`.
- `CompanyOutput.valuationNote` (optional): `{ why: Point, couldBeWrong: Point, label, fair }`. `label` and `fair` are copied by code from the input.
- `value.py`: `explain_value(company: CompanyInput, today: str, checked: dict, model, callbacks: list) -> dict` returning `{"valuationNote": {...} | None}`.
- Step name `"value"`, after `"write"`, in `PICK_STEPS`, `COMPANY_STEPS` and the canned steps.
- `noteFits(note, value: Valuation): boolean` in `valuation.ts`: same label, and `fair` within 2%; otherwise the note is hidden, as when research is reused at a new price.

- [ ] **Step 1: Write the failing Python tests** with a fake model: a figure not in the evidence is rejected and asked for once more; "you should buy" is rejected; label `unknown` or no valuation calls no model and gives `None`; an error inside the step gives `None` and the company still finishes; `label` and `fair` equal the input whatever the model wrote.
- [ ] **Step 2:** Run `.venv/Scripts/python -m pytest tests/test_value.py` in `agents/picks`. Expected: fails.
- [ ] **Step 3:** Implement with the same checks as `write.py` (`ADVICE`, `problem_with`, `ATTEMPTS`), sharing them rather than copying. A spent budget skips the note instead of failing the company.
- [ ] **Step 4:** Write the failing web tests: `noteFits` is false for another label or a fair price 3% away and true for 1%; an output without `valuationNote` still parses; a finished run saved with only five steps still shows as done. Implement until they pass.
- [ ] **Step 5:** Show the note under the valuation in the report, only when `noteFits`.
- [ ] **Step 6:** Run every suite side by side: `npm test`, picks pytest, sentiment pytest, `npx tsc --noEmit`, eslint on changed files, then `npm run build`.
- [ ] **Step 7:** Free sample run on three companies of one industry. Expected: the new step shows and finishes, with placeholder text.
- [ ] **Step 8:** Update `CLAUDE.md` (Ready to Buy, Peer comparison and screener paragraphs) and the spec's build notes. Tell the user what a small paid check would cost and ask before running it.

**Try it:** a sample run from `/ready-to-buy`.
