# Sentiment tool: design

Builds on `2026-12-10-sentiment-score-design.md`, which defines the verdict, the questions, the company profile and the question packs. This document covers running an analysis from the web app and showing how the verdict was reached.

## Intent

An investor opens **Tools → Sentiment**, picks a company, presses **Analyze** and is walked through the analysis visually: what the company is, what the figures say, what the research found, and why that adds up to the verdict. The aim is that they can see the reasons and check them, not just read a label.

## Goals

- A **Sentiment** entry in the Tools menu and a page at `/sentiment`.
- Run an analysis from the page, with visible progress while it runs.
- A walkthrough where every score leads to its reason, and every reason to its source.
- One walkthrough, used by both the tool and the company page's Sentiment tab.

## Non-goals

Visitors running analyses on a live site, user accounts, run limits or billing, comparing two companies' sentiment, exporting a report, scheduled refresh.

## Anti-goals

- A public address that spends AI credit.
- Charts that make a weak or thin result look certain.
- A progress display that shows steps the agent has not actually done.

## Who can run it (decided: local only)

Running is off unless all of these hold:

- `SENTIMENT_RUN_ENABLED=true` in `.env` (off by default, listed in `env.example`).
- The request is addressed to `localhost`, `127.0.0.1` or `[::1]`.
- The request's origin is the app itself, so another website open in the same browser cannot start a run.

The address check can be faked by another machine on the same network, so with the switch on, start the server bound to this machine only (`npm run dev -- -H 127.0.0.1`). This is for local use and is not protection enough for a live site.

When running is off, the page shows saved reports and no Analyze button.

## Approaches to running a 1–2 minute job

| Approach | Trade-off |
| --- | --- |
| **A. Job inside the Next.js server, page asks for progress (chosen)** | A reload or a closed tab does not lose a paid run. A server restart does. |
| B. One long streaming response | Less code, but a reload loses the run and the credit spent. |
| C. Separate worker service | Right for a live site; too much to build for local use. |

## How a run works

1. The page posts the symbol. The server checks the three conditions above.
2. If a report less than 24 hours old exists, it is shown, with **Run again** beside its date.
3. Otherwise the server starts the job and the page asks for its status every 2 seconds.
4. Only one run at a time. A second request is told which company is running.
5. The Python agent writes progress lines to stderr, marked so they are not mistaken for errors. The server turns them into step states: waiting, working, done, failed.
6. On success the report is saved and the walkthrough appears. On failure nothing is saved, the failed step and a plain reason are shown, and retrying is the user's choice because it costs again.

`npm run analyze` keeps working and uses the same code.

## The page

`/sentiment` shows a company search and the most recent saved analyses. `/sentiment?symbol=TCS` shows that company, so the link reproduces the view.

The walkthrough is one scrolling page with a step list that stays in view and fills in as the run progresses.

```
[ search company ]                              [ Analyze ]

 ● Company        TCS · IT services · Large
 ● Numbers        P/E 22.1  vs peers 27.4        +1
 ● Outlook        ▇▇▇▁▁   +20   5 of 5 answered
 ◐ Strengths      working…
 ○ Management
 ○ Verdict        Bearish ── Neutral ──▲── Strong bullish
```
(Figures in the sketch are made up.)

| Step | Shows |
| --- | --- |
| Company | What it does, how it earns, sector and size; which question packs applied; questions added or marked not applicable, with the reason |
| Numbers | Each figure against its comparison (P/E against peers, price against the 200-day average, growth, cash flow, debt, analyst rating) and the score it earned |
| Outlook, Strengths, Management | The area's score from -100 to +100; one bar per question from -2 to +2; select a bar for the reason and source links; unanswered questions stay visible as "No evidence found" |
| Verdict | Where the score falls on the five bands; confidence and how many questions were answered; how much each area added or took away; top 3 reasons for and against; red flags; how many reasons the reviewer removed; what would change the verdict; past verdicts with the price then |

- A red flag is also shown at the top of the page, so it cannot be missed by not scrolling.
- "Not enough data" shows what was found and what is missing, with no score bar.
- Every chart carries its numbers as text; colour is never the only signal.
- Works on a phone width: the step list moves above the content.
- Each view says it is research information, not investment advice, and that accuracy is unproven.

## What has to change underneath

- Reports must also save the Yahoo figures and comparisons used; today they keep only the reason text.
- Reports carry the company profile and question list from the main spec.
- Reports saved before this change still open; missing steps say "Not recorded for this report".

## Testing

- Tests for the run switch and both address checks, the one-run limit, progress-line reading, and failure saving nothing. They use a fake agent and cost nothing.
- Browser check of the running, finished, failed, "Not enough data" and switched-off states, in wide and narrow widths, light and dark.
- One paid end-to-end run, after asking.

## Build order

This is planned together with the company identity layer, because the first walkthrough step is the company profile.

## Left to the builder

Component layout and styling (existing cards, `lib/colors.ts`, `lib/format.ts`, Recharts), the status endpoint's shape, and exact wording.
