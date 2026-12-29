# Portfolio health check

**Why:** an investor adds the companies they hold (or watch) and wants one honest answer per company: how healthy is it, and what is driving it *now*? Past figures explain what happened; the outlook comes from today's news, the economy, the industry and the company's plans.

## What the user asked for

- A separate Portfolio tab with a table of companies the user adds.
- One "Check health" button that runs agents on the chosen companies in parallel.
- Sub-agents for news, macro, industry outlook and the company's plans and order book, plus peer strength and fundamentals.
- A structured, designed report per company with a sentiment: very bullish, bullish, neutral, bearish, very bearish.
- The present and the future matter more than the past.

## Segments and weights (builder's call)

| Segment | Weight | Answered by |
| --- | --- | --- |
| News: what is happening now | 20 | agent |
| Plans, order book, vision | 20 | agent |
| Economy: India, world, policy | 15 | agent |
| Industry outlook | 15 | agent |
| Strength against peers: ROE, ROCE, sales growth, EPS growth, expected EPS, share return | 15 | code |
| Fundamentals: ROE, ROCE, sales and EPS growth, debt, return against Nifty | 15 | code |

So 70 of 100 looks at now and next, 30 at the record. The report shows both halves, because a gap between them is the interesting part.

## Rules

- The AI never chooses the sentiment. Each question is answered -2 to +2 with cited pages; a reviewer removes claims the pages do not support; code adds it up.
- Segment score = 50 + 25 x mean answer, so 0 to 100 with 50 neutral. 75+ very bullish, 58 to 74 bullish, 43 to 57 neutral, 26 to 42 bearish, 25 or less very bearish. Cut-offs are rules of thumb.
- "Not enough data" unless half the questions that apply are answered and at least two of the four now-and-next segments are scored. Old figures alone never give a sentiment.
- A supported serious problem (auditor, fraud action, default, pledge) caps the sentiment at neutral.
- Lenders and insurers: no debt or ROCE signals.
- Peer signals: share of peers beaten, needing at least two peers with the figure.
- The lead agent writes past, now, next, drivers, risks and what to watch only from checked evidence. A point that names no evidence, or a figure its evidence does not contain, is dropped.
- Market cap by year is year-end price times today's share count, and is labelled an estimate: Yahoo has no market cap history. Volume by year is shown, not scored: heavy trading is neither good nor bad.
- One failed sub-agent leaves a gap in the report; it does not lose the run. All four failing does.

## How it runs

`/portfolio` keeps the list in localStorage (there are no accounts) → `POST /api/portfolio/check` queues companies, three at a time → figures from Yahoo → `python -m sentiment_agent.health` (four analysts at once, reviewer, lead) → code scores → `HealthReport` row → `/portfolio/SYMBOL`.

Runs spend AI credit: off unless `PORTFOLIO_RUN_ENABLED=true`, and only from this machine, like Sentiment and Research.

## Approaches

1. **New run in the existing web-research agent package (picked).** Reuses its search, citation table, reviewer and environment.
2. Run the Sentiment and Research agents and merge them. Least code, but twice the cost, no news timeline or Nifty comparison, and Research deliberately reads no news.
3. A separate agent package. Cleaner boundary, but duplicates search, sources and review.

The analysts are started by code rather than by a lead model: they always all run, really in parallel, with no credit spent deciding it.

## Not included

Quantities, buy prices, profit and loss, buy or sell advice, price targets, scheduled checks.
