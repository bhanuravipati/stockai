# Valuation through famous investors' lenses (design)

**Intent.** Today the report asks one valuation question (P/E against peers). An investor needs a second answer
beside "is this a good company?": "is this a good price?". The report should judge the price the way Graham,
Lynch, Buffett and a growth investor would, and against the stock's own past, in plain words.
Approved by the user on 2026-12-13 ("your view was right, go with it").

**Goals**
- Valuation becomes its own area with its own weight. New weights: macro and policy 15, competitive edge 25,
  plans/management/interest 25, financial health 15 (the old "reality" area, renamed), valuation 20.
- Code-scored lens questions, from Yahoo figures already fetched (no extra AI credit):
  - `valuation` (moves here): P/E against similar companies (unchanged rule).
  - `graham_value`: price against the Graham number, sqrt(22.5 x EPS x book value per share).
  - `lynch_value`: (earnings growth % + dividend yield %) / P/E; Lynch called 2 or more excellent, under 1 poor.
  - `buffett_quality`: return on equity with little debt ("a wonderful business").
  - `owner_yield`: free cash flow / market value, against India's 10-year government bond yield (7%).
  - `growth_upside`: price against the analysts' average target (at least 3 analysts).
  - `own_history`: today's P/E against its median year-end P/E over up to the last 5 years.
- Two AI-answered judgment questions in the same area: whether the company's edge justifies paying more than these
  rules suggest, and whether there is a margin of safety if growth disappoints.
- Lenders: `owner_yield` is switched off (free cash flow means little for a lender) and `pb_value` is added:
  price-to-book against the price-to-book its return on equity justifies (ROE / 13% cost of equity).
- A new walkthrough step, "Is the price right?", between Management and Verdict: one row per lens with a plain
  word (attractive, fair, expensive, doesn't apply), the figures behind it, and the AI answers with sources.

**Non-goals.** No new data provider. No buy/sell advice; the disclaimer stays. No change to how areas combine.

**Anti-goals.** A lens with missing or meaningless inputs (loss-making, negative book value, too few analysts or
past years) says "doesn't apply" and does not count, never a made-up score. Old reports still open and their
score breakdown still adds up with the weights they were scored with.

**Approaches**
1. Own area with code-scored lenses plus two AI questions (chosen): price visibly moves the verdict; most of it is
   exact and free.
2. Extra questions inside the current area at 20%: scores stay comparable with old reports, but price barely
   moves the verdict, against why the user wants this.
3. Let the AI judge each lens from search: costs credit, is less exact than arithmetic on known figures.

**Decided.** Approach 1. Scoring bands (each -2..+2):
- graham_value, price / Graham number: <=0.7 +2, <=1.0 +1, <=1.5 0, <=2.5 -1, else -2.
- lynch_value, ratio: >=2 +2, >=1.5 +1, >=1 0, >=0.5 -1, else -2 (growth capped at 50%).
- buffett_quality, ROE: >=20% +2, >=15% +1, >=10% 0, >=5% -1, else -2; one step lower when debt is over 1x equity.
- owner_yield, FCF yield: >=7% +2, >=5% +1, >=3% 0, >=1% -1, else -2.
- growth_upside, target / price - 1: >=25% +2, >=10% +1, >=-5% 0, >=-15% -1, else -2.
- own_history, P/E / past median: <=0.8 +2, <=0.95 +1, <=1.1 0, <=1.3 -1, else -2 (needs 3+ past years).
- pb_value, actual P/B / (ROE / 0.13): <=0.7 +2, <=1.0 +1, <=1.3 0, <=1.8 -1, else -2.
Word on the page: +2/+1 attractive, 0 fair, -1/-2 expensive, none doesn't apply.
The two AI questions go to a fifth specialist, "valuation", which gets the Yahoo figures and the lens results.
Reports without a valuation area are shown with the old weights (20/30/30/20).

**Left to the builder.** Exact sentences for each lens, the layout of the new step, prompt wording.

**Cost note.** A fifth specialist adds roughly a fifth to each run's time and credit.
