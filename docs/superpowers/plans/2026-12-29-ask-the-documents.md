# Ask the documents Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Built natively in one session.

**Goal:** Question the documents of a finished run from its page.
**Architecture:** `python -m picks_agent ask` (JSON in, JSON out) over the existing `Knowledge`/`ask`; a local-only route; one client component.
**Tech stack:** Python/langchain agents, Next.js route handlers, zod, SWR.
**Spec:** `docs/superpowers/specs/2026-12-29-ask-the-documents-design.md`

## Global Constraints

- `knowledge.py` is not edited: another session is working in it. No commit until the user asks. No paid call without the user's yes.
- Documents only; fixed sentences for advice, report and other questions.

## Review Focus

- The planner fails: the question itself is searched. (Task 1)
- One company breaks or runs out of credit: the others still answer. (Task 1)
- A symbol or page id that is a path: refused. (Tasks 1, 2)
- Old or broken `localStorage`: starts empty. (Task 2)
- A company with no saved pages: left out, and the box hides when none has any. (Task 2)

## Tasks

- [ ] **1. `agents/picks/picks_agent/chat.py`, `tests/test_chat.py`, `ask` in `__main__.py`.**
  `reply(request: ChatRequest, root: Path, model, reader, budget: Budget) -> dict`, giving `{message, leftOut, companies: [{symbol, name, parts: [{question, status, answer, quotes: [{pageId, title, kind, text}], missing, notes}]}]}`; status is `answered | part | quotes | none | failed`.
- [ ] **2. `lib/picks/ask-types.ts` (zod, labels, `markQuote`), `ask-files.ts` (`askable`, `readPage`), `ask-store.ts`, tests, and routes** `GET|POST /api/picks/run/[id]/ask`, `GET /api/picks/run/[id]/[symbol]/pages/[page]`.
- [ ] **3. `components/picks/ask-documents.tsx`**, on the run page and the report page. Screenshots at 1280 and 390.
- [ ] **4. Notes in `CLAUDE.md`; all Python and web tests, tsc, eslint.** Then ask before one paid question.
