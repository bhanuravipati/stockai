# Sentiment Score: design

## Intent

An everyday investor opens a company and sees the strongest reasons for and against it, backed by real data, so they can decide with more confidence. Runs locally first; going live is a later step.

Discussion draft: https://claude.ai/artifact/Bwh7D21bczYVFc1uwx6ZzF

## Goals

- A **Sentiment** tab on `/company/[symbol]` with a verdict, score, confidence, top 3 reasons for, top 3 against, red flags, four pillar breakdowns and source links.
- Every reason is traceable to a source.
- Each verdict is saved with the share price, so accuracy can be checked later.

## Non-goals (this version)

Backtesting, paid FII/DII or pledge data feeds, a button that lets visitors generate reports, scheduled refresh, deployment.

## Anti-goals

- A verdict backed by facts the AI made up.
- Showing only the good news.
- Presenting the verdict as a price forecast or as advice.

## Approaches

| Approach | Trade-off |
| --- | --- |
| **A. Inside the Next.js app (chosen)** | One codebase, fastest to judge report quality. Generation must move to a background worker before going live. |
| B. Separate Python AI service | Scales better, but two programs to build before the first report. |

A was chosen. All logic lives in `lib/sentiment/` so it can move into a service later.

## How it works

1. `npm run analyze -- TCS` runs on the developer's machine.
2. Numbers come from Yahoo Finance through the existing `lib/yfinance.ts`. Code scores them.
3. Claude (`claude-opus-5-5`) searches the web and answers the research questions, each with source ids. Answers citing a source that the search did not return are discarded.
4. Code combines the answers into the verdict. The AI never chooses the verdict.
5. The report is saved to Postgres. The tab only reads saved reports.

`--numbers-only` skips step 3 and needs no AI account.

## Pillars

| Pillar | Weight | Answered by | Questions |
| --- | --- | --- | --- |
| Macro and policy | 20 | AI | 5 |
| Competitive edge | 30 | AI | 7 |
| Plans, management, market interest | 30 | AI | 7 |
| Valuation and financials | 20 | Code, from Yahoo data | 7 |

## Scoring rules

- Each answer is an integer from -2 to +2, or unanswered. An answer with no valid source counts as unanswered.
- Pillar score = mean of its answered questions × 50.
- Total = weighted mean over pillars that have a score.
- Coverage = answered ÷ asked. Below 0.5 the verdict is "Not enough data".
- Strong bullish ≥ 50; Bullish 15 to 49; Neutral -14 to 14; Bearish -49 to -15; Strong bearish ≤ -50.
- A sourced red flag (auditor resignation or qualified accounts, fraud or manipulation action, default or sharp rating downgrade, high and rising promoter pledge) caps the verdict at Neutral.
- Confidence: High if coverage ≥ 0.8 and pillar scores span 80 points or less; Medium if coverage ≥ 0.65; otherwise Low. Numbers-only reports are always Low.

Freshness and source quality, mentioned in the discussion draft, are not part of confidence in this version.

## Constraints

- No user accounts. No public endpoint may spend AI credit.
- Financial companies: debt-to-equity and cash-flow questions do not apply and stay unanswered.
- Every report page says it is research information, not investment advice, and that accuracy is unproven.
- Before public launch, check whether publishing verdicts falls under SEBI's research analyst rules.

## Left to the builder

Visual layout of the tab (follow existing cards and `lib/colors.ts`), exact prompt wording.
