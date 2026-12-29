# Sentiment: Company Identity and Tool Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Questions that fit the company, and a local Tools → Sentiment page that runs an analysis and walks the investor through it.

**Architecture:** The Python agent gains four steps around its research: company profile, question plan (packs plus gated proposals), specialists, reviewer. Next.js keeps numbers, scoring and saving, runs the agent as an in-memory job, and renders one walkthrough component in both the tool page and the company tab.

**Tech Stack:** Python 3.13, `deepagents` 0.7, `langchain` 1.6 (`create_agent`, `AgentMiddleware`), pydantic; Next.js 16 App Router, Prisma 7, SWR, Recharts, zod; `pytest` and Node's test runner through `tsx`.

**Specs:** `docs/superpowers/specs/2026-12-10-sentiment-score-design.md` (sections "Company identity and question sets", "Scoring rules") and `docs/superpowers/specs/2026-12-13-sentiment-tool-ui-design.md`.

## Global Constraints

- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code (`AGENTS.md`).
- Size: large from Rs 1,00,000 crore (`1e12` rupees), mid from Rs 33,000 crore (`3.3e11`), else small.
- At most 2 added questions and 2 "not applicable" marks per researched pillar (`macro`, `edge`, `execution`); none for `reality`. Red-flag checks stay in every specialist prompt.
- A profile and question plan are reused for 90 days unless `--refresh`, a sector or industry change, or a new `QUESTIONS_VERSION`.
- A saved report under 24 hours old is shown instead of starting a run.
- Running from the web needs `SENTIMENT_RUN_ENABLED=true`, a host of `localhost`, `127.0.0.1` or `[::1]`, and a same-origin request. No other route spends AI credit.
- The agent never scores and never touches the database.
- Page text reaches a model only inside `<untrusted-web-page>` tags.
- Disclaimer, verbatim: "Research information, not investment advice. The accuracy of these verdicts has not been proven."
- Automated tests use fake models and fake runs. A paid run needs the user's yes.
- Python tests: `agents/sentiment/.venv/Scripts/python -m pytest -q agents/sentiment/tests`.

## Review Focus

1. Yahoo gives no sector or industry: the run continues on the core list, lender status comes from a sourced model answer or stays unknown (Task 3).
2. Old saved reports with no profile, questions or numbers still open (Task 9).
3. A pack or added question is shown with its own text, not looked up in the core list (Task 9).
4. The reviewer skips an item: that answer is removed, not kept (Task 4).
5. The server restarts mid-run: the page shows no spinner and offers to run again (Task 7).

## File Structure

| File | Responsibility |
| --- | --- |
| `lib/sentiment/questions.ts` | Core list, packs, version |
| `agents/sentiment/sentiment_agent/questions.py` | Resolve packs, gate proposals (pure) |
| `agents/sentiment/sentiment_agent/identity.py` | Company profile and pack router |
| `agents/sentiment/sentiment_agent/review.py` | Reason-against-page check |
| `agents/sentiment/sentiment_agent/agent.py` | Wires the run in order, progress |
| `lib/sentiment/profile.ts` | Reuse rule (pure) |
| `lib/sentiment/deps.ts` | Database dependencies shared by CLI and web |
| `lib/sentiment/run-access.ts`, `jobs.ts`, `progress.ts` | Who may run, one job at a time, step states |
| `lib/sentiment/view.ts` | Numbers the walkthrough draws (pure) |
| `components/sentiment/*` | Walkthrough, step list, tool view |
| `app/sentiment/page.tsx`, `app/api/companies/[symbol]/sentiment/run/route.ts`, `app/api/sentiment/recent/route.ts` | Page and endpoints |

---

### Task 1: Core list and packs

**Files:**
- Modify: `lib/sentiment/questions.ts`, `lib/sentiment/types.ts`, `scripts/export-questions.ts`, `agents/sentiment/sentiment_agent/questions.json` (generated), `agents/sentiment/sentiment_agent/agent.py` (`load_questions`)
- Test: `lib/sentiment/questions.test.ts`

**Interfaces — Produces:**
- `type PackId = "lender" | "it_services" | "pharma" | "government"`
- `PACKS: Record<PackId, { adds: Question[]; switchesOff: string[] }>`, `QUESTIONS_VERSION = 2`
- `questions.json`: `{ "core": Question[] (all 27), "packs": Record<PackId, {adds, switchesOff}> }`
- `load_catalog() -> dict` replaces `load_questions()`; until Task 5, `load_questions()` returns the core questions whose pillar is not `reality`.

Pack questions (all phrased so +2 is good):

| Pack | id | pillar | text |
| --- | --- | --- | --- |
| lender | `margin_trend` | reality | Is the lending margin (NIM) holding up or improving? |
| lender | `loan_deposit_growth` | reality | Are loans and deposits growing steadily? |
| lender | `bad_loans` | reality | Are bad loans low and falling? |
| lender | `capital_adequacy` | reality | Is capital comfortably above the regulatory minimum? |
| it_services | `deal_wins` | execution | Are large deal wins strong and rising? |
| it_services | `headcount_attrition` | execution | Are hiring and staff turnover at healthy levels? |
| it_services | `ai_effect` | edge | Does AI help more than hurt its existing revenue? |
| pharma | `regulator_findings` | execution | Is it clear of serious findings by drug regulators such as the USFDA? |
| pharma | `product_pipeline` | edge | Is the pipeline of new products strong? |
| government | `policy_control` | macro | Is it free of government price or policy control that hurts shareholders? |
| government | `dividend_stake_sale` | execution | Do dividend and stake-sale plans favour shareholders? |

`lender.switchesOff = ["revenue_growth", "cash_conversion", "debt_level"]`; the other packs switch off nothing.

- [ ] **Step 1: Failing test** — "pack question ids are unique and never reuse a core id"; "every switched-off id is a core id"; "lender switches off revenue_growth, cash_conversion, debt_level".
- [ ] **Step 2:** `npm test` → FAIL (`PACKS` not exported).
- [ ] **Step 3:** Add the data, write the new JSON shape in the export script, run `npx tsx scripts/export-questions.ts`, update `load_questions`.
- [ ] **Step 4:** `npm test` and pytest → PASS.
- [ ] **Step 5:** Commit `feat: company-type question packs`.

---

### Task 2: Resolve and gate the question list

**Files:**
- Create: `agents/sentiment/sentiment_agent/questions.py`
- Modify: `agents/sentiment/sentiment_agent/contract.py`
- Test: `agents/sentiment/tests/test_questions.py`

**Interfaces — Produces** (all `Wire` models):
- `Question(id, pillar, text)`
- `ProposedQuestion(pillar: str, text: str, public_source: str, plus_two_means: str)`
- `NotApplicable(question_id: str, reason: str)`
- `Proposal(add: list[ProposedQuestion], not_applicable: list[NotApplicable])`
- `Rejected(what: str, reason: str)`
- `QuestionPlan(packs: list[str], added: list[Question], not_applicable: list[NotApplicable], rejected: list[Rejected])`
- `gate(proposal: Proposal, packs: list[str], catalog: dict) -> QuestionPlan`
- `resolve(plan: QuestionPlan, catalog: dict) -> list[Question]` (core − pack switch-offs − not applicable + pack adds + added)
- `researched(questions, catalog) -> dict[str, list[Question]]` keyed by specialist: `macro`, `edge`, `execution`, and `financials` for pack questions in `reality`; empty groups omitted.

Gate rules: added ids are `added_<pillar>_<n>`; reject an addition outside the three researched pillars, over the cap, with a blank `public_source` or `plus_two_means`, or whose text shares 60% or more of its words (Jaccard, lower-cased, punctuation removed) with a question already in the list. Reject a mark with a blank reason, an unknown id, a `reality` id, or over the cap.

- [ ] **Step 1: Failing tests** — `test_third_addition_to_a_pillar_is_rejected` (2 kept, 1 in `rejected`); `test_addition_to_reality_is_rejected`; `test_near_duplicate_is_rejected` ("Does government policy support the company's industry?"); `test_mark_without_reason_is_rejected`; `test_third_mark_in_a_pillar_is_rejected`; `test_lender_plan_drops_debt_and_adds_bad_loans`; `test_core_list_alone_has_27`; `test_lender_questions_go_to_financials_specialist`.
- [ ] **Step 2:** pytest → FAIL (no module).
- [ ] **Step 3:** Implement. A rejected proposal never raises.
- [ ] **Step 4:** pytest → PASS.
- [ ] **Step 5:** Commit `feat: gate the agent's proposed questions`.

---

### Task 3: Company profile and router

**Files:**
- Create: `agents/sentiment/sentiment_agent/identity.py`
- Modify: `contract.py`, `prompts.py` (`IDENTITY`), `sources.py` (`SourceRegistry(prefix="s")`), `agent.py` (`ReportWhenSpent(log, limit, report_name="PillarFindings")`)
- Test: `agents/sentiment/tests/test_identity.py`

**Interfaces — Produces:**
- `Facts(sector: str | None, industry: str | None, market_cap: float | None, price: float | None)`
- `Sourced(text: str, source_ids: list[str])`, `RevenueSource(name, detail, source_ids)`, `Flag(value: bool | None, source_ids)`
- `IdentityFindings(matches_company: bool, business_summary: Sourced, revenue_sources: list[RevenueSource], is_lender: Flag, is_insurer: Flag, government_owned: Flag, export_heavy: Flag, cyclical: Flag, recently_listed: Flag)` (model output)
- `CompanyProfile(symbol, name, exchange, sector, industry, market_cap, size: "large"|"mid"|"small"|None, business_summary, revenue_sources, is_lender, is_insurer, government_owned, export_heavy, cyclical, recently_listed: bool | None, sources: list[Source])`
- `build_profile(input, facts, model, backend, limits) -> CompanyProfile`
- `select_packs(profile) -> list[str]`

Code settles `is_lender` (industry contains `Banks`, `Credit Services` or `Mortgage Finance`) and `is_insurer` (industry starts with `Insurance`) when industry is known. Otherwise, and for the other flags, the model's value counts only with a known source id. Profile sources use their own table with ids `p1`, `p2`, … so a reused profile never collides with a run's `s` ids. Packs: `lender` if lender; `it_services` if industry is `Information Technology Services`; `pharma` if industry starts with `Drug Manufacturers`; `government` added when government-owned.

- [ ] **Step 1: Failing tests** — `test_size_boundaries` (`1e12` large, `3.3e11` mid, below small, `None` → `None`); `test_bank_industry_makes_a_lender_without_the_model`; `test_missing_industry_and_unsourced_flag_stays_unknown` (packs `[]`); `test_wrong_company_stops_the_run` (match "different company"); `test_unsourced_summary_stops_the_run` (match "business"); `test_no_price_stops_before_any_model_call`; `test_government_pack_is_added_on_top_of_lender`.
- [ ] **Step 2:** pytest → FAIL.
- [ ] **Step 3:** Implement with `create_agent(model, tools, system_prompt=IDENTITY…, response_format=ToolStrategy(IdentityFindings))` and the existing budget and report-when-spent middleware.
- [ ] **Step 4:** pytest → PASS.
- [ ] **Step 5:** Commit `feat: company identity check and pack router`.

---

### Task 4: Reviewer

**Files:**
- Create: `agents/sentiment/sentiment_agent/review.py`
- Modify: `sources.py`, `tools.py`, `prompts.py` (`REVIEWER`)
- Test: `agents/sentiment/tests/test_review.py`

**Interfaces — Produces:**
- `SourceRegistry.add_passage(source_id: str, text: str) -> None`, `SourceRegistry.passage(source_id: str) -> str` (a fetched page replaces the search snippet; cut to 8000 characters)
- `ReviewVerdicts(items: list[ReviewItem])`, `ReviewItem(id: str, supported: bool)`
- `review(answers, red_flags, registry, model) -> tuple[list[Answer], list[RedFlag], int]` — third value is the number removed

One model call per batch of up to 8 claims, each cited page listed once per call. A removed answer has `score=None`, `reason=""`, `source_ids=[]`. Unscored answers are not sent.

- [ ] **Step 1: Failing tests** — `test_unsupported_reason_becomes_unanswered`; `test_item_the_reviewer_skips_is_removed`; `test_unsupported_red_flag_is_dropped`; `test_passages_are_wrapped_as_untrusted`; `test_fetched_page_replaces_snippet`.
- [ ] **Step 2:** pytest → FAIL.
- [ ] **Step 3:** Implement; have `web_search` and `fetch_page` record passages.
- [ ] **Step 4:** pytest → PASS.
- [ ] **Step 5:** Commit `feat: check each reason against its page`.

---

### Task 5: Wire the run and report progress

**Files:**
- Modify: `agent.py`, `contract.py`, `prompts.py` (`PROPOSE`, `FOCUS["financials"]`), `__main__.py`
- Test: `agents/sentiment/tests/test_agent.py`

**Interfaces:**
- Consumes: `build_profile`, `select_packs`, `gate`, `resolve`, `researched`, `review`
- Produces: `ResearchInput` gains `facts: Facts`, `saved: SavedPlan | None` where `SavedPlan(profile: CompanyProfile, plan: QuestionPlan)`
- Produces: `ResearchResult` gains `profile: CompanyProfile`, `question_plan: QuestionPlan`, `questions: list[Question]`, `removed_by_review: int`
- Produces: `run_research(input, model, backend, limits=Limits(), progress: Callable[[str, str], None] = ...)`
- Produces on stderr, one line per change: `PROGRESS {"step": "...", "state": "working"|"done"}` with step `company`, `outlook` (macro), `strengths` (edge), `management` (execution), `numbers` (financials), `verdict` (review; only `working`)

With `saved`, the profile and proposal steps are skipped. Specialists are exactly the keys of `researched(...)`. Specialist start and finish come from `before_agent` and `after_agent` middleware.

- [ ] **Step 1: Failing tests** — `test_added_question_is_researched_and_returned`; `test_saved_plan_skips_identity_and_proposal` (model never sees those prompts); `test_bank_run_has_a_financials_specialist`; `test_removed_answers_are_counted`; `test_red_flag_instructions_survive_not_applicable_marks`; `test_progress_reports_each_step_working_then_done`; `test_progress_lines_are_prefixed_on_stderr`. Extend `ScriptedModel` to answer the identity, proposal and reviewer prompts; keep the existing tests passing.
- [ ] **Step 2:** pytest → FAIL.
- [ ] **Step 3:** Implement in the spec's order: profile → packs → proposal → gate → specialists → reviewer. The proposal is a `create_agent` call with `ToolStrategy(Proposal)` and no tools.
- [ ] **Step 4:** pytest → PASS.
- [ ] **Step 5:** Commit `feat: company-specific research run with progress`.

---

### Task 6: Save profiles, plans and figures

**Files:**
- Create: `lib/sentiment/profile.ts`, `lib/sentiment/deps.ts`, `lib/sentiment/progress.ts`
- Modify: `types.ts`, `analyze.ts`, `research.ts`, `numbers.ts` (`industry?`, `marketCap?`, export `median`), `fetch-numbers.ts`, `scripts/analyze.ts` (`--refresh`), `prisma/schema.prisma`
- Test: `lib/sentiment/profile.test.ts`, `analyze.test.ts`, `research.test.ts`

**Interfaces — Produces:**
- Prisma: `model CompanyProfile { id String @id @default(cuid()); companyId String @unique; company Company @relation(fields: [companyId], references: [id], onDelete: Cascade); data Json; builtAt DateTime }`
- `SavedProfile { profile: CompanyProfile; plan: QuestionPlan; version: number; questionsVersion: number; sector: string | null; industry: string | null; builtAt: string }`
- `reusable(saved: SavedProfile | null, facts: {sector, industry}, now: Date, refresh: boolean): boolean`
- `Report` gains optional `profile`, `questionPlan`, `questions`, `listVersion`, `numbers: NumbersInput`, `removedByReview`
- `type StepId = "company" | "numbers" | "outlook" | "strengths" | "management" | "verdict"`; `type StepState = "waiting" | "working" | "done" | "failed"`; `parseProgress(line: string): { step: StepId; state: StepState } | null`
- `runPythonResearch(input, opts?: { onProgress?, run? })`
- `analyzeStock(symbol, deps, opts?: { refresh?: boolean; onProgress?: (step: StepId, state: StepState) => void })`
- `AnalyzeDeps` gains `loadProfile(companyId)`, `saveProfile(companyId, SavedProfile)`
- `prismaDeps(): AnalyzeDeps` (research included)

`analyzeStock` scores `research.questions` (core `reality` list when there is no research) and appends `profile.sources` to the report's sources. The profile is saved only after the report is; `version` rises by 1 each rebuild. `research.ts` reads stderr line by line and keeps `PROGRESS` lines out of error messages.

- [ ] **Step 1: Failing tests** — "a profile 89 days old is reused, 90 days is not"; "refresh, a sector change or a new questions version rebuilds"; "switched-off questions do not count against coverage"; "the report keeps the figures, profile and profile sources"; "failed research saves neither report nor profile"; "progress lines reach the callback and not the error text".
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement; run `npx prisma db push` and `npx prisma generate`.
- [ ] **Step 4:** `npm test` and `npx tsc --noEmit` → PASS.
- [ ] **Step 5:** `npm run analyze -- TCS --numbers-only` → prints a verdict and exits 0.
- [ ] **Step 6:** Commit `feat: save company profiles, question plans and figures`.

---

### Task 7: Running from the web

**Files:**
- Create: `lib/sentiment/run-access.ts`, `lib/sentiment/jobs.ts`, `app/api/companies/[symbol]/sentiment/run/route.ts`, `app/api/sentiment/recent/route.ts`
- Modify: `env.example` (`SENTIMENT_RUN_ENABLED=false`), comment in the existing sentiment route
- Test: `lib/sentiment/run-access.test.ts`, `jobs.test.ts`

**Interfaces — Produces:**
- `runAllowed(env: Record<string, string | undefined>, request: { host: string | null; origin: string | null; method: "GET" | "POST" }): boolean` — POST needs an `origin` whose host equals `host`
- `Job { symbol; state: "running" | "done" | "failed"; steps: Record<StepId, StepState>; error?: string; startedAt: string }`
- `createJobs()` returning `start(symbol, work: (onProgress) => Promise<void>): { job: Job } | { busy: string }` and `get(symbol): Job | null`; one instance kept on `globalThis`
- `GET …/run` → `{ canRun: boolean, job: Job | null }`
- `POST …/run` body `{ again?: boolean }` → 202 `{ job }`, 200 `{ recent: true }`, 403, 404 unknown company, 409 `{ error, symbol }`
- `GET /api/sentiment/recent` → `{ items: { symbol, name, verdict, score, createdAt }[] }`, latest per company, 10 at most

- [ ] **Step 1: Failing tests** — "off unless the switch is exactly true"; "a LAN host is refused"; "[::1]:3000 is allowed"; "a POST from another origin or with none is refused"; "a second start while one runs returns busy"; "a failed job marks its working steps failed and frees the slot"; "an unknown symbol has no job".
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Read `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md`, then implement. The job promise is started and not awaited; its rejection is caught into the job.
- [ ] **Step 4:** `npm test`, `npx tsc --noEmit` → PASS. With the switch off, `curl -X POST localhost:3100/api/companies/TCS/sentiment/run` → 403.
- [ ] **Step 5:** Commit `feat: run an analysis from the app, local only`.

---

### Task 8: The tool page

**Files:**
- Create: `app/sentiment/page.tsx`, `components/sentiment/sentiment-view.tsx`, `components/sentiment/step-list.tsx`
- Modify: `components/site-header.tsx`

**Interfaces:**
- Consumes: the three endpoints above, `useCompanySearch`, `StepId`
- Produces: `StepList({ steps: Record<StepId, StepState> })`; `SentimentView` with the selected company in `?symbol=`
- Renders `<Walkthrough report history />` from Task 9 (stub with the verdict line until then)

Menu entry: title `Sentiment`, description `See why a stock looks strong or weak`, href `/sentiment`, badge `New`. Follow the `/compare` shape: server page wrapping a client view in `<Suspense>`, SWR, URL as the state. Poll the run status every 2 seconds only while the job is running; refetch the report when it finishes. No Analyze button when `canRun` is false. A failed run shows the failed step, the reason, and "Try again (uses AI credit)". A recent report shows its date with "Run again".

- [ ] **Step 1:** Build the page; `npx tsc --noEmit` and `npm run lint` show no new problems.
- [ ] **Step 2:** In the browser with the switch off: menu entry, search, recent list, saved report, no button.
- [ ] **Step 3:** Commit `feat: sentiment tool page`.

---

### Task 9: The walkthrough

**Files:**
- Create: `lib/sentiment/view.ts`, `components/sentiment/{walkthrough,company-step,numbers-step,pillar-step,verdict-step}.tsx`
- Modify: `app/company/[symbol]/sentiment/page.tsx` (render `Walkthrough`, link to `/sentiment?symbol=`)
- Test: `lib/sentiment/view.test.ts`

**Interfaces — Produces:**
- `questionsFor(report: Report): Question[]` — `report.questions`, else the core list
- `contributions(pillars: PillarResult[]): { id: PillarId; points: number }[]` (score × weight ÷ total scored weight)
- `scalePosition(score: number): number` (0–100 along −100..+100)
- `figureRows(numbers: NumbersInput, answers: Answer[]): { id; label; value: string; against: string | null; score: AnswerScore | null }[]`
- `Walkthrough({ report, history })`

What each step shows is the table in the UI spec. Use `lib/colors.ts`, `lib/format.ts` and Recharts; load the `dataviz` skill before drawing.

- [ ] **Step 1: Failing tests** — "a report with no questions falls back to the core list"; "a pack question keeps its own text"; "contributions add up to the score within 1"; "an unscored pillar contributes nothing"; "scale position is 0, 50, 100 at −100, 0, +100"; "a figure with no data is kept with a null score".
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement `view.ts`, then the components. Missing parts of old reports read "Not recorded for this report".
- [ ] **Step 4:** `npm test`, `npx tsc --noEmit`, `npm run build` → PASS.
- [ ] **Step 5:** Browser check: an old TCS report, "Not enough data", a red-flag report (seeded row), phone width, light and dark.
- [ ] **Step 6:** Commit `feat: visual walkthrough of the analysis`.

---

### Task 10: Stability check and real runs

**Files:**
- Create: `lib/sentiment/stability.ts`, `scripts/stability.ts`
- Test: `lib/sentiment/stability.test.ts`

**Interfaces — Produces:** `stability(runs: { verdict: Verdict; score: number | null }[]): { sameVerdict: boolean; spread: number | null; passed: boolean }` — passes when the verdicts match and the spread is 10 or less. The script runs a symbol 3 times without saving reports, reusing the first run's profile in memory, and prints each verdict, score and token use.

- [ ] **Step 1: Failing tests** — "same verdict and spread of 10 passes"; "spread of 11 fails"; "one different verdict fails".
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: stability check`.
- [ ] **Step 6:** Ask the user before spending credit: one TCS and one HDFCBANK run from the page, then `scripts/stability.ts TCS`. Report results as they are, including a failed target.

---

## Not in this plan

The tool-calling eval script and removing `@anthropic-ai/sdk` from the earlier plan's Tasks 12 and 13; anything needed for a live site.
