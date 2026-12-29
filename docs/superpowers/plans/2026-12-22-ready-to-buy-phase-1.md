# Ready to Buy, Phase 1 (the funnel): Implementation Plan

> Executed by an outside agent (agy) one task at a time; the Claude Code session reviews each task before sending the next.

**Goal:** A screen leads to chosen industries and then to at most 10 finalists, with a reason for every company left out. No AI.

**Architecture:** Pure functions in `lib/picks` rank and select. One route ranks the whole screener snapshot and returns the screen's matches. The page holds its state in the URL.

**Spec:** `docs/superpowers/specs/2026-12-22-ready-to-buy-design.md`, sections 5, 7, 13, 15, 16.

## Global Constraints

- Read `CLAUDE.md` and `AGENTS.md` first. Read `node_modules/next/dist/docs/` before writing a page or route.
- **Do not run git commands that change anything** (no commit, add, stash, checkout, reset). The tree holds the user's uncommitted work.
- Do not read or print `.env`. Do not install packages. Do not start any AI run.
- Edit only the files a task lists.
- Write the test first, see it fail, then implement. Tests use Node's test runner and never touch the network or database.
- Missing is not zero. Never name a company, symbol or sector outside tests (the one exception: `isFinancial` already exists).
- Colour never carries meaning alone. Pages must work on a phone.

## Review Focus

- A company with no industry: it cannot be chosen; the page says how many are in this state.
- An industry where only one company passes: it is compared with all companies of that industry, and sends nobody if below 50.
- Symbols containing `&` (M&M) survive the URL round trip.
- A hand-edited link (unknown symbol in `pick`, more than 10 picks, bad query): shows what is valid, never crashes.
- An empty snapshot table: "still loading" message, not an empty result.

---

### Task 1: Types and ranking

**Files:** Create `lib/picks/types.ts`, `lib/picks/rank.ts`, `lib/picks/rank.test.ts`.

**Interfaces (produces)**

```ts
// types.ts
import type { PeerFetchResult } from "@/lib/yfinance";   // type-only: this file must be safe in the browser
export type PartId = "quality" | "growth" | "value" | "safety";
export interface RankedRow {
  company: PeerFetchResult;           // symbol, name, sector?, industry?, figures
  score: number | null;               // 0-100, not rounded
  parts: Record<PartId, number | null>;
  known: number;                      // how many of this company's ranking figures exist
  financial: boolean;                 // isFinancial(sector) from lib/portfolio/figures
  usesSector: boolean;                // true when any figure was compared within the sector
}
// rank.ts
export function rankUniverse(rows: PeerFetchResult[]): RankedRow[];  // same order as input
```

**Rules (spec section 7)**

| Part | Weight | Figures | Financial companies |
|---|---|---|---|
| quality | 35 | `roe`, `operatingMargin` | `roe`, `roa` |
| growth | 25 | `revenueGrowth`, `earningsGrowth` | same |
| value | 25 | `peRatio`, `priceToBook` (lower is better) | same |
| safety | 15 | `debtToEquity` (lower is better), `freeCashFlow / marketCap` | none |

- Points for a figure = (others beaten + 0.5 × others tied) / number of others × 100.
- The others are every row with the same `industry` that has the figure. If fewer than 5 rows (the company included) in the industry have it, use the same `sector` instead and set `usesSector`. No sector, or nobody else to compare with: the figure earns no points.
- `peRatio` or `priceToBook` of 0 or less is missing. A missing or zero `marketCap` makes the cash figure missing.
- Part = mean of its figure points. Score = weighted mean of the non-null parts.
- `known` counts figures the company has (max 8, or 6 for financial), whether or not they could be compared.

**Tests to write first** (build rows with a small helper):

- [ ] five companies in one industry, only `roe` = 0.1, 0.2, 0.3, 0.4, 0.5 → scores 0, 25, 50, 75, 100
- [ ] five equal `roe` values → every score 50
- [ ] `debtToEquity` 10 beats 200 (safety part 100 vs 0, five companies)
- [ ] `peRatio` -5: that company's `value` is null and `known` does not count it
- [ ] industry with 2 companies inside a sector of 6 → `usesSector` true and compared across 6
- [ ] a `sector: "Financial Services"` company: `safety` null, `roa` counts toward quality, `known` max 6
- [ ] a company with no figures → `score` null, `known` 0
- [ ] a part with no figures does not pull the score toward zero

Run `npm test` and `npx tsc --noEmit`.

### Task 2: Finalists

**Files:** Create `lib/picks/finalists.ts`, `lib/picks/finalists.test.ts`; add types to `lib/picks/types.ts`.

**Interfaces**

```ts
export type ExclusionReason = "too_little_data" | "made_a_loss" | "below_average" | "not_top_three" | "over_the_limit";
export interface Selection { finalists: RankedRow[]; excluded: { row: RankedRow; reason: ExclusionReason }[] }
export const MAX_FINALISTS = 10;
export const MAX_INDUSTRIES = 10;
export function selectFinalists(matches: RankedRow[], opts: { industries: string[]; dropped: string[] }): Selection;
```

**Rules**

- Only matches whose `company.industry` is chosen and whose symbol is not dropped are considered; others appear in neither list.
- First failing check gives the reason, in this order: `too_little_data` (`known` < 5, or < 4 when `financial`, or `netIncome` missing, or `score` null), `made_a_loss` (`netIncome` <= 0), `below_average` (`score` < 50), `not_top_three`.
- Order by score, ties by larger `marketCap`. Up to 3 per industry.
- If more than 10 remain: keep the best of each chosen industry, fill the rest by score; the others are `over_the_limit`.
- More than `MAX_INDUSTRIES` industries: throw `RangeError`.
- `finalists` is ordered by score.

**Tests to write first:** one per reason; score exactly 50 qualifies; a tie is broken by market cap; 4 industries × 3 qualifiers gives 10 finalists with every industry present and 2 `over_the_limit`; 11 industries throws; a dropped company is in neither list; a lone weak company in an industry yields no finalist.

Run `npm test` and `npx tsc --noEmit`.

### Task 3: Universe and routes

**Files:** Create `lib/picks/universe.ts`, `lib/picks/funnel.ts`, `lib/picks/funnel.test.ts`, `app/api/picks/funnel/route.ts`, `app/api/picks/ownership/route.ts`.

**Consumes:** `rankUniverse`; `compileScreen`, `evaluateRow` (`lib/screener`); `snapshotRowToPeerMetrics`, `getOwnership` (`lib/yfinance`); `refreshUniverse`, `isSnapshotStale` (`lib/screener-universe`); `cleanSymbols` (`lib/portfolio/symbols`).

**Interfaces**

```ts
// universe.ts (server only)
export function readUniverse(): Promise<{ rows: PeerFetchResult[]; dataAsOf: Date | null }>; // all ScreenerMetric rows, sector and industry kept
// funnel.ts (pure)
export interface Funnel { matches: RankedRow[]; universeSize: number }
export function buildFunnel(rows: PeerFetchResult[], plan: ScreenPlan): Funnel;
```

- `buildFunnel` ranks **all** rows first, then keeps those passing `evaluateRow(plan.rowAst, company)` and, when `plan.sector` is set, whose sector equals `plan.sector.yahooSector`. Matches are ordered by score, nulls last.
- `GET /api/picks/funnel?q=`: 400 for an empty, over-500-character or invalid query (same error shape as `app/api/companies/screen/route.ts`); 503 `{ loading: true, error }` when the snapshot is empty, after scheduling `refreshUniverse("full", { includeGrowth: true })` with `after`; a stale snapshot is served and refreshed after. Success: `{ matches, universeSize, dataAsOf }`, no paging.
- `GET /api/picks/ownership?symbols=A,B`: at most 30 symbols through `cleanSymbols`-style validation (write the limit of 30 here; `cleanSymbols` caps at 20, so call it on chunks), `getOwnership` 3 at a time with `mapWithConcurrency`. Returns `{ ownership: Record<string, Ownership | null> }`. Pass each company's exchange from Prisma when known.

**Tests to write first** (for `buildFunnel`): a match's rank reflects non-matching companies of its industry; the sector condition filters; a row missing the screened metric is excluded.

Run `npm test` and `npx tsc --noEmit`.

### Task 4: The page

**Files:** Create `app/ready-to-buy/page.tsx`, `app/ready-to-buy/ready-view.tsx`, components in `components/picks/`, `lib/picks/url.ts`, `lib/picks/url.test.ts`. Modify `components/site-header.tsx` (add one Tools entry, label "Ready to Buy", href `/ready-to-buy`; change nothing else in that file).

**Interfaces**

```ts
// url.ts
export interface PickState { q: string; drop: string[]; ind: string[]; pick: string[] | null; hold: "short" | "medium" | "long"; risk: "low" | "medium" | "high" }
export function readState(params: URLSearchParams): PickState;   // defaults: hold medium, risk medium, pick null; at most 10 picks
export function writeState(state: PickState): string;            // query string; defaults left out
```

**Page (spec sections 5 and 15):** server `page.tsx` wraps the client view in `<Suspense>`; SWR with `lib/swr-fetcher`; `router.replace(..., { scroll: false })`, following `app/screens/new/screen-editor-view.tsx`.

1. **Screen:** `QueryEditor`, `ContextualHint`, `ReferenceChips`, a Run button; matches listed with a Remove control (`drop`).
2. **Industries:** matches grouped by sector then industry, each "6 of 31 passed your screen" needs the industry's total: add `industryCounts: Record<string, number>` to the funnel response and `Funnel` (count over all rows, with a test). Checkboxes (`ind`), at most 10. Holding time and risk selects. An "Anything we should look into?" box (max 500 characters) kept in component state only, never in the URL.
3. **Compare:** one table per chosen industry with rank score, the four parts, figures formatted with `formatPeerValue`, shareholding (insiders labelled "mostly promoters"), and each company's reason when left out. Checkboxes preselect `selectFinalists(...)`; changing them sets `pick`; never more than 10.
4. A summary line "N companies selected". No start button yet (a later phase). Footer: "Research to help you decide, not investment advice. Not from a SEBI-registered adviser."

Show the snapshot date and "the largest N or so companies". States: nothing run, loading, snapshot loading (503), error, no matches, no finalists.

**Tests to write first** (`url.test.ts`): round trip keeps a symbol containing `&`; 12 picks are cut to 10; unknown `hold`/`risk` fall back to medium; defaults are omitted.

Run `npm test`, `npx tsc --noEmit`, `npm run lint`.
