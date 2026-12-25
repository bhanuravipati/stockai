# Ready to Buy, Phase 7: winners

**Status: built on 25 Dec 2026, no AI spending.** Tried in a browser on the three saved runs: changing a setting made no request, and list and report agreed. The paid check of five new companies has not been done.
Spec: `../specs/2026-12-22-ready-to-buy-design.md`, sections 5 (step 7), 11, 15, 17. No AI spending to build it. Stays on Haiku.

**Goal:** when a run finishes, its page becomes a ranked list you can adjust by holding time and risk, and that shows how far to trust each result.

## What was found first (24 Dec 2026, free)

The six saved reports, scored by today's rules:

| Company | Under 1 year | 1 to 5 years | Over 5 years | Volatility, Yahoo | Volatility against the Nifty |
|---|---|---|---|---|---|
| CGCL | 67 top pick | 65 top pick | 64 wait | 0.015 | 0.81 |
| EMMVEE | 57 wait | 72 wait | 83 wait | none | 0.56 (57 weeks) |
| HEXT | 57 wait | 60 wait | 62 wait | none | 1.00 |
| INFY | 51 wait | 52 wait | 52 wait | 0.02 | 0.71 |
| IIFL | 45 skip | 49 skip | 51 wait | 0.334 | 1.55 |
| PREMIERENE | 38 skip | 47 skip | 53 wait | -0.178 | 1.24 |

1. **Holding time works.** It moves scores and verdicts.
2. **The risk setting does nothing on any of them.** Its main rule uses Yahoo's volatility figure ("beta"), which is not usable here: Reliance is 0.147 there and 1.11 against the Nifty. Yahoo does not say which index it uses; its figures are nearer to those against the American S&P 500.
3. **CGCL is a top pick by a hair** and stops being one over 5 years. A list that says only "65, Top pick" hides that.
4. The list and the report each get their score a different way. Saved runs held in memory keep old scores until a restart.

Research used:
- Saying plainly how uncertain a figure is costs little trust, and numbers cost less than vague words (five experiments, 5,780 people): https://pmc.ncbi.nlm.nih.gov/articles/PMC7149229
- Showing confidence helps people judge when to trust an AI, but does not by itself make their decisions better: https://arxiv.org/abs/2001.02114. So the page shows the facts behind the confidence and the main worry, not only a label. (Read as abstract and summaries, not in full.)

## What you will see

```
Ready to Buy · 23 Dec 2026       Holding: [1 to 5 years v]   Risk: [Medium v]
3 studied -> 1 top pick

1  Capri Global Capital      TOP PICK   65/100   CLOSE CALL
   One-sentence headline.
   Record ####  Growth ###  Price trend ####  News ##
   Main worry: one sentence.
   Rests on: 6 of 6 counted answers · annual report read · 1 day old
   Over 5 years this would be: Wait                         Read report ->
2  Hexaware ...              WAIT       60/100
> How this run was done (steps, time)
```

With no top pick: "Nothing here is strong enough today", then the closest companies and what holds each one back.

## Decisions

- **One place for the score.** The run route returns each finished company's saved groups, risk figures and short story parts; the page works out score and verdict with `judge`. The saved run no longer decides what is shown.
- **Holding time and risk live in the link** (`hold`, `risk`), carried from the first page and into the report. Changing them makes no request.
- **Order:** top pick, wait, skip, not enough data; then the higher unrounded score; then the name.
- **Volatility is worked out by code** from two years of weekly prices against the Nifty, with at least 52 weeks, else "not known". Cut-offs stay 1.2 (low risk) and 1.6 (medium). Older reports hold Yahoo's figure, so it is ignored there and the page says "not known".
- **An unknown risk figure is said out loud**, in place of passing silently.
- **Close call:** within 3 points of the 50 or 65 line. A rule of thumb. (Researching a company twice may move it by up to 8.)
- **How reliable:** facts, never an invented percentage for one company: counted answers present (of 6), company reports read, claims removed by the checker, age of the research and of the price. One note for the whole page: the AI answers that count were right about 82% of the time in our checks of six companies, and may do worse on others.
- **Serious problems and open allegations** show on the card itself.
- Sample runs show made-up data and never a ranking.

## Tasks (tests first in each)

1. **Volatility** - `lib/picks/beta.ts` `betaAgainst(stock, index): number | null`; used in `prepare.ts`; `RiskFacts.betaIndex?: "nifty"`, and `judge` ignores a beta without it. Tests: a stock that moves twice the index gives 2; 51 weeks gives null; missing weeks are not joined; an old saved figure is ignored.
2. **Ranking** - `lib/picks/winners.ts` `rankWinners(cards, options)` with verdict, close call, what the other holding times would say, the main worry and reliability facts. Tests: order, ties, no top pick, a red flag, no data, both sides of a close call, and the table above.
3. **Data** - `run-store.ts` `readCards(runId)`; the run route adds `cards`. Works after a restart, and while a run is still going.
4. **Winners page** - `components/picks/winners.tsx`, `winner-card.tsx`; shown when a run is done, above the progress view, which folds away. Phone width, keyboard, words as well as colour.
5. **Report** - the same two controls; price chart with day, week and month (`TechnicalsPanel` exists already); reliability facts beside the score.
6. **Counts and left out** - a new run saves how many companies were screened, matched and in the chosen industries, and the finalists not studied. Older runs leave that line out.
7. **Finish** - spec and `CLAUDE.md`; all tests, types and lint; try it in the browser on the three saved runs.

## Done when

- Changing holding time reorders the list with no request (watched in the browser).
- The risk setting changes at least one verdict in a test with real Nifty-based figures.
- A run with no top pick looks finished.
- List and report always agree.

**Not part of this approval:** the spec also asks for a paid check of five new companies, 19 of 20 claims supported. It is the only fair test of the 82%. I will ask separately, with the cost, once the page works.
