# Research tab: storage, API and page

**Why:** the equity research agent writes a scored report, but nothing in the app can store or show one. Investors need the Research tab described in `2026-12-19-equity-research-score-design.md`. This is a small, approved design for the app side only (Tasks 11 and 12 of `docs/superpowers/plans/2026-12-19-equity-research-agents.md`).

## Goals
- Store reports and serve the latest plus history per company.
- Show the score page exactly as the score design's "Page" section says, with Sentiment's page states (loading, none yet, running, failed, switched off).
- Work for any company; nothing company-specific in code.

## Non-goals / anti-goals
- No change to scoring, the agent or the report schema.
- No paid model run without the user's yes. The run route exists but is off by default (`EQUITY_RUN_ENABLED`).
- No buy/sell wording; no price forecast.

## Approaches
1. **Table + API + page, reports loaded by import command (picked, user approved).** Works end to end, testable without paid runs.
2. Page only, reading a JSON file. Faster, but nothing real to show and throwaway work.
3. Wire the run route first. Needs paid runs to see anything.

## Design
- `EquityReport` Prisma table (`companyId, score, band, evidence, status, report Json, createdAt`), created with `prisma db push` locally; never accept a migrate reset.
- `lib/equity/` types checked with zod; bad agent output is rejected; source links must be http or a local document.
- `GET /api/companies/[symbol]/research` returns `{ report, history }`. `GET|POST …/research/run` follows the Sentiment run route.
- `npm run import:research -- FILE` stores a saved report so it can be shown without paying.
- Page and tab: `app/company/[symbol]/research/page.tsx`, `components/research/{research-view,report-view}.tsx`, tab after Sentiment. Reuses `lib/format.ts` and `lib/colors.ts`; print stylesheet for PDF.
- Reports saved before scoring (`score` missing) still render, with a note that no score exists.
- Verify with a hand-made scored sample (full, partial, empty), 390 px wide, light and dark, print preview. One real rebuild only after the user agrees.

## Left to the builder
Visual layout of the dial and cards, colours per band (follow `lib/colors.ts`).
