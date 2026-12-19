# Equity research score and report page

**Why:** a retail investor wants to know quickly whether a stock deserves their time. Each research report ends in one score out of 100 answering: *is this a strong company at a good price?* The page shows the categories behind it, what to look at, what to be careful about and what to expect next.

## What the user decided

Nine categories and weights: undervalued 25, fundamentals and EPS 20, future growth (with order book and expansion) 15, resilience 10, management 10, shareholding (with FII interest) 5, products and services 5, economy 5, analyst ratings 5. The big number is how strong the stock looks, with the strength of the evidence shown beside it. Cheapness is capped when the business is weak ("cheap for a reason").

## Rules

- Code scores every figure, so the same figures give the same score. The AI rates only management, products, and the order book and expansion plans: 1 to 5, from verified evidence it must name. A rating with no evidence is not used. The economy is scored by code from the verified tailwinds and headwinds.
- Each category shows the signals behind it: the figure, what it was compared with, and the points out of 100.
- A signal without data is left out and named as missing. A category with none is "not scored", never zero, and the other weights scale up. There is no total unless valuation, fundamentals and at least 60 of the 100 weight are scored.
- A loss-making company scores 0 on price-to-earnings: no profit supports the price. One-off gains do not count as earnings; normalised profit decides.
- Lenders: no debt-to-equity or cash-flow signals; bad loans, capital adequacy and price-to-book against return on equity instead.
- Cheap for a reason: if fundamentals or resilience is below 40, valuation counts for at most 50.
- Serious warnings cap the total: negative net worth 35; losses in three straight years 45; bad loans up by half in a year 60; early-stage bad loans at three times the last quarter 60. Code reads the loan tables itself, so a warning does not depend on the AI noticing.
- Bands: 65 and up "Worth a closer look", 45 to 64 "Mixed", below 45 "Be careful". Never "buy" or "sell". The report's stance follows the band.
- Evidence: strong (90+ of the weight scored and fully verified), partial (70+), thin (less).
- What to expect next: management's stated plans and pressures already visible, each cited; what would raise or lower the view. No price forecast.

## Page

A Research tab at `/company/[symbol]/research`: score and evidence; warnings; nine category cards that open to their signals; look at / be careful about; what to expect next; figures; conflicts; missing; sources; disclaimer. Prints cleanly. It says how this differs from the Sentiment score, and that the score has not been proven to predict returns.

## Approaches

1. **Code scores, AI rates only what needs reading (picked).** Repeatable and explainable; the cutoffs are rules of thumb.
2. AI gives the score. Simple, but the number changes between runs.
3. Reuse the Sentiment score. It asks other questions, from web research, and would hide this report's evidence.

## Not included

Share-price targets, buy/sell advice, portfolio suitability. Cutoffs and caps are the builder's choices and live in one file, `equity_agent/scoring.py`.

## Known gaps

Yahoo gives one institutional total, so FII interest needs a shareholding pattern in the user's documents. Order books need documents too.
