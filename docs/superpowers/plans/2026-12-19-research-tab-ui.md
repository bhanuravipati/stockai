# Research Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store, serve and show the equity research report and its score out of 100 in a Research tab at `/company/[symbol]/research`.

**Architecture:** An `EquityReport` table holds the agent's report JSON. A zod schema (`lib/equity/types.ts`) mirrors the Python wire format and is the only gate between agent output and the page. The API and run route copy the Sentiment ones. The page renders a stored report; reports saved before scoring have no `score` and still render.

**Tech Stack:** Next.js 16 (read `node_modules/next/dist/docs/` before writing Next code), Prisma 7, zod 4, SWR, Tailwind v4, `node:test` via `npm test`.

**Spec:** `docs/superpowers/specs/2026-12-19-research-tab-ui-design.md`, built on `docs/superpowers/specs/2026-12-19-equity-research-score-design.md` (the "Page" section and "Rules") and Tasks 11–12 of `docs/superpowers/plans/2026-12-19-equity-research-agents.md`.

## Global Constraints

- Works for any company; no company name, symbol or figure in code (only in tests and fixtures).
- No buy/sell wording, no price forecast. Bands: 65+ "Worth a closer look", 45–64 "Mixed", below 45 "Be careful", plus "Not enough data" when there is no total.
- Evidence labels: strong, partial, thin. A category with no score is "Not scored", never 0.
- The run route is off unless `EQUITY_RUN_ENABLED=true`, local host only. **No paid model run without the user's yes.** Tests use fakes and never touch the network or Python.
- Database: use `prisma db push` locally; **never accept a `migrate dev` reset**, and stop if it warns of data loss. Write the migration SQL by hand for this table only.
- Page must state how it differs from the Sentiment score and that the score has not been proven to predict returns. Print cleanly.
- Reuse `lib/format.ts`, `lib/colors.ts` (`gainLossText`, tokens `text-gain`/`text-loss`), `lib/swr-fetcher.ts`, and Sentiment's page states. Base-ui gotchas in `CLAUDE.md` apply (`DropdownMenuLabel` needs a group; plain `<input>` for text fields).
- Unwrap `params` with `use()` in new client pages.

## Review Focus

- A report saved before scoring (`score` absent): page renders, says there is no score, offers no number.
- `score.overall` null with band `not_enough_data`: no big number, shows coverage and what is missing.
- A category with `score` null: "Not scored" with its `missing` list; never drawn as 0.
- Agent output with a source link that is neither `http(s)` nor a local `/docs/...` path: rejected, not rendered as a link.
- The run is switched off or another run is in progress: the page says so, and no button starts a paid run.
- Report text is untrusted: never injected as HTML.

---

### Task 1: Report types and display rules

**Files:**
- Create: `lib/equity/types.ts`, `lib/equity/view.ts`
- Test: `lib/equity/types.test.ts`, `lib/equity/view.test.ts`

**Interfaces:**
- Produces: `EquityReportSchema` (zod) and `type EquityReport` matching `FinalEquityReport.to_wire()` camelCase (fields in `agents/equity/equity_agent/schemas/{report,score,findings,plan}.py`; `score` optional). `parseEquityReport(json: unknown): EquityReport` throws `Error` with a readable message.
- Produces in `view.ts`: `bandLabel(band): string`, `bandTone(band): "gain" | "neutral" | "loss" | "muted"`, `evidenceLabel(e): string`, `categoryOrder: CategoryId[]` (valuation, fundamentals, growth, resilience, management, shareholding, products, economy, analysts), `categoryState(c): "scored" | "not_scored"`, `isSafeSource(url: string): boolean` (http/https, or `/docs/` local path with no `..`), `sourceHref(s: ReportSource): string | null`.

- [ ] **Step 1: Write failing tests**
  - types: `"a saved report from before scoring is accepted"` (no `score`) using a trimmed fixture inlined in the test; `"a report with a score is accepted"`; `"bad agent output is rejected"` (e.g. `overall: 120`); `"a source link that is neither http nor a local document is rejected"` (`javascript:alert(1)`, `file:///etc/passwd`).
  - view: `bandLabel("closer_look") === "Worth a closer look"`, `"mixed" → "Mixed"`, `"be_careful" → "Be careful"`, `"not_enough_data" → "Not enough data"`; `isSafeSource` false for `javascript:`, `/docs/../x`; `categoryState({score: null,...}) === "not_scored"` and `score: 0` is `"scored"`.
- [ ] **Step 2:** `npm test` → FAIL (modules missing).
- [ ] **Step 3:** Implement both files. Mirror Python field names via camelCase; `.strict()` objects like the Python `Strict` base; urls validated by `isSafeSource`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** `git add lib/equity && git commit -m "feat: research report types and display rules"`

### Task 2: Storage, import command and read API

**Files:**
- Modify: `prisma/schema.prisma`, `package.json` (script `import:research`)
- Create: `prisma/migrations/20261219120000_equity_reports/migration.sql`, `lib/equity/deps.ts`, `scripts/import-research.ts`, `app/api/companies/[symbol]/research/route.ts`
- Test: `lib/equity/deps.test.ts`

**Interfaces:**
- Consumes: `parseEquityReport` (Task 1).
- Produces: `model EquityReport { id, companyId, company (cascade), score Int?, band String, evidence String, status String, report Json, createdAt; @@index([companyId, createdAt]) }` and `Company.equityReports EquityReport[]`. `bandOf(report): string`, `rowFromReport(companyId, report): {companyId, score, band, evidence, status, report}` (pure; `band`/`evidence` are `"none"` for unscored reports, `status = report.verificationStatus`). `saveEquityReport(report): Promise<void>` in `deps.ts` (finds company by symbol; throws `Unknown company X` if none). `GET /api/companies/[symbol]/research` → `{ report: EquityReport | null, history: {createdAt, score, band, evidence}[] }` (20 newest, never spends AI credit; unknown company → empty result).

- [ ] **Step 1:** Write failing test `"an unscored report is stored with no score and band none"` and `"a scored report keeps its score, band and evidence"` against `rowFromReport`.
- [ ] **Step 2:** `npm test` → FAIL. Implement `rowFromReport`.
- [ ] **Step 3:** Add the model to the schema; hand-write the migration SQL for this table only (follow `20261213160000_sentiment_reports_and_profiles`). Run `npx prisma db push` locally; stop if it warns of data loss. `npx prisma generate`.
- [ ] **Step 4:** Implement `saveEquityReport`, the route (copy `app/api/companies/[symbol]/sentiment/route.ts`, parse stored JSON with `parseEquityReport` and return an error 500 message rather than crash on bad rows), and `scripts/import-research.ts` (`npm run import:research -- FILE`: `import "dotenv/config"` first, read file, `parseEquityReport`, `saveEquityReport`, print symbol and score or "no score").
- [ ] **Step 5:** Run `npm test`, `npx tsc --noEmit`. Then `npm run import:research -- agents/equity/runs/MUTHOOTFIN.json` and `curl localhost:<port>/api/companies/MUTHOOTFIN/research` shows the report with no `score`. (This needs the company in the database; if absent, open its page once.)
- [ ] **Step 6:** Commit: `feat: store and serve equity research`

### Task 3: Run route and progress (off by default)

**Files:**
- Modify: `lib/sentiment/jobs.ts`, `lib/sentiment/run-access.ts`
- Create: `lib/equity/progress.ts`, `lib/equity/research.ts`, `app/api/companies/[symbol]/research/run/route.ts`
- Test: `lib/sentiment/jobs.test.ts` (extend), `lib/sentiment/run-access.test.ts` (extend), `lib/equity/research.test.ts`

**Interfaces:**
- Produces: `createJobs(stepIds: readonly string[] = SENTIMENT_STEP_IDS)`; existing Sentiment behavior and tests unchanged. `EQUITY_STEP_IDS = ["documents","plan","verify","report"]`, `parseProgress` for them (same `PROGRESS ` prefix). `runAllowed(env, req, switchName = "SENTIMENT_RUN_ENABLED")`. `runEquityResearch(input: {symbol,name,exchange,sector,industry,today}, { run?: Spawn, onProgress? }): Promise<EquityReport>` spawns `python -m equity_agent` in `agents/equity/.venv`, JSON on stdin, report on stdout, validated with `parseEquityReport`; timeout 20 min. `GET|POST …/research/run` as the Sentiment run route (`{canRun, job}`; 403 when off; 409 when busy).

- [ ] **Step 1:** Write failing tests: `"research and sentiment jobs keep separate steps"` (a job from `createJobs(EQUITY_STEP_IDS)` has `documents`/`report` keys and no `verdict`); `"the run switch is off by default"` (no `EQUITY_RUN_ENABLED` → `runAllowed(..., "EQUITY_RUN_ENABLED")` false; Sentiment's switch alone does not enable it); `"the agent's error is shown without progress lines"`; `"bad agent output is rejected"` with a fake `Spawn`.
- [ ] **Step 2:** `npm test` → FAIL. Implement. Use a fresh module-level `equityJobs` on `globalThis` so Sentiment and Research do not block each other's slot.
- [ ] **Step 3:** Route: company from `prisma.company.findUnique` (same as Sentiment, via `companyForRun`); no "recent" shortcut. The route only launches the Python agent; it must never be called in tests.
- [ ] **Step 4:** `npm test`, `npx tsc --noEmit` → PASS. Confirm with `curl` that `POST …/run` returns 403 with the switch unset.
- [ ] **Step 5:** Commit: `feat: research run route, off by default`

### Task 4: Research tab and page

**Files:**
- Create: `app/company/[symbol]/research/page.tsx`, `components/research/research-view.tsx` (states and data), `components/research/report-view.tsx` (the report), `components/research/category-card.tsx`, `components/research/score-dial.tsx`, `lib/equity/sample.ts` (fixtures: `scoredSample`, `partialSample`, `emptySample`, `unscoredSample`; dev/test only, generic fictional company)
- Modify: `components/company/tab-nav.tsx` (add `{ label: "Research", segment: "research" }` after Sentiment), `app/globals.css` (print rules only if not possible with Tailwind `print:` classes)
- Test: `lib/equity/view.test.ts` (extend if view helpers are added)

**Interfaces:**
- Consumes: `GET /api/companies/[symbol]/research`, `…/research/run` (Task 3), `EquityReport` and view helpers (Task 1).
- Produces: `ResearchView({symbol})` handling loading, none yet, running (steps from `EQUITY_STEP_IDS`), failed (job error text), switched off, and report; `ReportView({report, history})`.

Page order, per the score design: score and evidence → warnings (each with its cap) → nine category cards (weight, score or "Not scored", opens to signals: label, value, compared with, points, rule/AI, source) → look at (`thesisFor`) / be careful about (`thesisAgainst`) → what to expect next (`expectNext`, `guidance`, `whatWouldChange`; no price forecast) → figures (`metrics` with period, basis, source) → conflicts (`contradictions`) → missing (`notCovered` and per-category `missing`) → sources → disclaimer, the Sentiment difference note, and "has not been proven to predict returns". Stance wording follows the band, never "buy"/"sell".

- [ ] **Step 1:** Add the tab and a bare page that renders `ResearchView`; run `npm run dev` and open `/company/MUTHOOTFIN/research` (data from Task 2). Expected: a saved pre-score report renders with a "no score for this report" note.
- [ ] **Step 2:** Build `score-dial`, `category-card`, `report-view` against `lib/equity/sample.ts` fixtures (render fixtures temporarily through a dev-only query `?sample=scored|partial|empty|unscored`, removed before commit). Cards use native `<details>`-style expansion or base-ui collapsible with keyboard access. Render report text as plain text only.
- [ ] **Step 3:** Page states: copy the structure of `app/company/[symbol]/sentiment/page.tsx` and `components/sentiment/sentiment-view.tsx` (skeleton, none yet, running with step list, failed, switched off). The run button appears only when `canRun` is true and says it uses AI credit.
- [ ] **Step 4:** Check in the browser (Chrome tools) for: scored, partial, empty, unscored sample; failed run; switched off; 390 px wide; light and dark; print preview with card contents expanded when printing. Fix what is wrong.
- [ ] **Step 5:** Run `npm test`, `npm run lint`, `npm run build`. Expected: PASS, no new lint errors.
- [ ] **Step 6:** Add the agent, its setup and `npm run import:research` / `EQUITY_RUN_ENABLED` to `CLAUDE.md`. Commit: `feat: research tab`

### Task 5 (only with the user's yes): one real scored report

- [ ] Ask the user before anything paid. Free first: `python -m equity_agent score agents/equity/runs/<DIR>` (no model) to see whether a saved run produces a score. If it needs the AI for management/products/order-book ratings, tell the user the cost and wait for their yes, then store the result with `npm run import:research`.

## Self-review

- Spec coverage: storage, API, import, run route (off), tab, page sections, print, unscored fallback, safe links, mobile/dark checks: Tasks 1–4. Real-run step: Task 5, gated.
- Types: `EquityReport`, `parseEquityReport`, `EQUITY_STEP_IDS`, `saveEquityReport`, `runEquityResearch` are defined once (Tasks 1–3) and used with the same names in Task 4.
