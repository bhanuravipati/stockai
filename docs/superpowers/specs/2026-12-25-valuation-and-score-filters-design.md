# Valuation, run filters and a score metric: design

Approved in chat on 25 Dec 2026, revised the same day after checking the fair price research. Adds to `2026-12-22-ready-to-buy-design.md`.

## Why

Get from "good company" to "good company at a good price" quickly. A report has a confidence score and a verdict, but never says whether the share is overpriced, by how much, or what an investor could gain if the price moved to fair.

## Goals

1. Beside every verdict: over or underpriced, by how much, and the fair price range.
2. Compare each company with the top companies of its industry, side by side.
3. Filter Recent runs by industry, minimum score, verdict and valuation. Choices live in the page link.
4. `Confidence Score` and `Fair Price Gap` as screener metrics, from each company's latest report, with its date.

## Not goals

- No prediction of a price or a date. The possible gain is what closing the gap would give, and is worded that way.
- The confidence score's rules and the verdict's rules do not change.
- The AI never sets or changes a number.

## Four viewpoints, one vote each

| Viewpoint | How its price is worked out |
|---|---|
| **Its industry** | Median of two estimates: P/E on expected earnings, and EV/EBITDA, against the industry's usual. Past P/E when there is no expected one. |
| **Top companies of its industry** | The same two estimates against the five best-ranked others. |
| **Its own past** | Usual year-end P/E × today's earnings per share. Needs 3 profitable years, each using that year's own share count. |
| **The business itself** | Cash flow over 10 years and after, discounted. Only when free cash flow was positive in each of the last 3 years. Financial companies use book value × (ROE − 6%) ÷ (13% − 6%) instead. |

- Top companies are ranked on quality, growth and safety. The app's usual ranking also rewards being cheap, which would make the comparison circular.
- Industry comparisons need 3 other companies; the whole industry falls back to the sector as the current price score does. Financial companies use P/E and P/B, as EV/EBITDA does not apply.
- Cash flow assumptions: 13% required return (the app's existing figure), growth starting at the company's own past rate held between 3% and 20%, and easing to 6%. The report states them, and shows the result at 12% and 14%.

## The answer

- **Fair price:** median of the viewpoints. **Range:** lowest to highest viewpoint.
- **Gap:** fair price ÷ price − 1. Its size is the number the page shows: for overpriced, how far the price is above fair (price ÷ fair price − 1).
- **Underpriced / Overpriced:** a gap of at least 25%, with more than half the viewpoints on that side of the price.
- **Methods disagree:** neither of those, and either a gap that large without that majority, or one viewpoint at least 25% above the price and another at least 25% below.
- **Fairly priced:** anything else. **Can't tell:** fewer than two viewpoints.
- When only the two industry viewpoints exist, it says "Only compared with similar companies".

Wording: `Underpriced: fair price ₹1,320, now ₹1,000. If the price reached it, that would be a 32% gain, before dividends.` and `Overpriced: ₹1,000 now, 25% above the fair price of ₹800. Reaching it would be a 20% fall.` Below it: "An estimate, not a forecast: the price may never get there." No possible gain is shown for Methods disagree or Can't tell.

The estimates, the price and their date are saved with the report. The label is worked out when shown, like the score.

## Beside the answer, not in it

- **Graham, Lynch and Buffett:** pass or fail with a reason, using the health check's existing rules.
- **What the price assumes:** the yearly growth in cash flow that would justify today's price. For a loss-making company: the yearly profit it would need at its industry's usual P/E.
- **Analysts' average target,** labelled as their view, with 3 or more analysts.
- **Top companies table:** each one's P/E on expected earnings, EV/EBITDA, and how far it is over or underpriced against the others, labelled as that comparison alone.

## Why these choices

Tested on 25 Dec 2026 on about 500 Indian companies. This shows how closely a method tracks today's prices, not future returns.

| Method | Typical miss |
|---|---|
| P/E on expected earnings vs industry | 35% |
| EV/EBITDA vs industry | 41% |
| Past P/E vs industry | 43% |
| P/B vs industry | 48% |
| Graham number | 67% (middle value is 35% of the price) |
| Expected P/E and EV/EBITDA: whole industry / five best ranked / five largest | 37% / 36% / 40% |

- The first design's 15% limit is dropped: the best method misses by 35%. The 25% limit is a judgement, not proven.
- Published studies agree that expected earnings track prices best (Liu, Nissim and Thomas 2002) and that earnings beat cash flow over short forecasts (Penman and Sougiannis 1998). Only summaries were read.

## Two faults to fix first

- **Currency:** Yahoo labels HCL Tech's rupee accounts as dollars. Fixed by `lib/money.ts` from the user's other session, waiting to be merged.
- **Share count:** past P/E divides old profits by today's shares. Coforge's usual P/E reads about 55 instead of about 38. This also feeds the current price score, so some scores may move; the user sees before and after first.

## Explanation (subagent)

Runs on Haiku as the last AI step, after the summary; code then works out the score as it does today. It gets the finished valuation and the checked answers, and writes why the price looks this way and what could make it wrong. Same checks as the summary: only figures from its evidence, no advice, no prediction. If it fails, the report is saved without it.

## Existing reports

The 11 companies get the valuation from free Yahoo figures at today's price, dated today, without a written explanation. New explanations come only with new paid runs, each needing the user's own yes.

## Screener

Values come from the latest report per company. A company without a report is left out, as for any missing metric. `Fair Price Gap` is empty for Methods disagree and Can't tell. Results show the report date.

## Approaches considered

| Way | Trade-off |
|---|---|
| **Median of independent viewpoints (chosen)** | Can be checked and repeated; often says "Methods disagree" |
| Average every known theory | More opinions, but Graham's rule would make nearly everything look overpriced |
| AI estimates the price | Can weigh more, but only 60% of its key answers were right in the last check |
| Analysts' target only | Someone else's prediction, and missing for small companies |

## Before the app is public

Price targets fall under SEBI's research analyst rules. Whether a calculated fair price counts is not settled here; the user should check.

## How it is built

The look goes to the user's design session after a plain working version. Every phase ends with something to try in the browser. Free sample runs use one industry. File layout and the backfill command are left to the builder.

## Build notes (25 Dec 2026)

- Labels for the 11 saved reports: 3 overpriced, 2 underpriced, 2 fair, 1 methods disagree, 3 can't tell. No score or verdict changed.
- Yahoo's EV/EBITDA for Infosys and HCL Tech was about 93 times too high (rupees over dollars). It is now worked out from its parts. This moved Hexaware from "44% underpriced" to "fairly priced".
- One measure of a gap is used everywhere: overpriced is how far the price is above fair, underpriced is what it could gain. The screener's Fair Price Gap is fair price over price, less 1, so it is negative when overpriced.
- The agent gets the page's own sentences instead of raw figures, so its explanation cannot use another figure.
- A failed or unaffordable explanation never costs the company its report.
- Paid tests on Coforge, ICICI Bank and Infosys (Haiku) found the AI miscounting the ways of looking and contradicting itself. Code now writes "Why the price looks this way", including what another required return would change, so every saved report with a fair price shows it. The AI writes only "Why this could be wrong". A refused answer is saved in `value.json` under `rejected`, with the reason. This smaller job has been tested with a scripted model only.
- `npm run export:vocab` still has to be run where the `ai-service` folder exists.
- After the review: the label uses the size the page shows, so 25% above fair is already overpriced (it was 33%). The top companies are not a second viewpoint when they are the same companies as the industry comparison. An explanation is also hidden once the price has moved by over 2%.
