# Second five-company run, 2026-12-23: spoiled by a search outage

One paid Haiku run after the [repairs](../plans/2026-12-23-five-company-repairs.md), on the same companies, figures and questions as the [first check](2026-12-23-five-company-check.md), without `crowd_mood`. 25 minutes, 4.27M tokens in and 0.19M out, about $0.52.

Rerun the scorecard free, from `agents/picks`: `PYTHONUTF8=1 .venv/Scripts/python evals/report.py eval-5b-2026-12-23 eval-5-2026-12-23`. It compares only questions asked in both runs.

**This run does not show whether the repairs raised accuracy.** The free web search was failing. The analysts' saved notes for Karur Vysya and Eicher speak of timeouts. A test straight after the run gave one timeout and four empty answers out of six ordinary queries.

| Metric | Before | Now | Before, BEL and Britannia only | Now, same two |
|---|---|---|---|---|
| Right, of all questions | 55/90 (61%) | 43/90 (48%) | 25/36 (69%) | 26/36 (72%) |
| Right, of those answered | 55/81 (68%) | 43/60 (72%) | 25/35 (71%) | 26/35 (74%) |
| Wrong, of those answered | 3/81 (4%) | 3/60 (5%) | 0/35 | 0/35 |
| Answered (coverage) | 81/90 (90%) | 60/90 (67%) | 35/36 (97%) | 35/36 (97%) |
| Objections right | 13/20 (65%) | 10/17 (59%) | 6/8 (75%) | 6/7 (86%) |

| Right/flawed/wrong/blank | Before | Now |
|---|---|---|
| BEL | 13/4/0/1 | 11/6/0/1 |
| BRITANNIA | 12/6/0/0 | 15/3/0/0 |
| EICHERMOT | 14/2/2/0 | 10/2/3/3 |
| KARURVYSYA | 8/5/1/4 | 0/1/0/17 |
| SUNPHARMA | 8/6/0/4 | 7/2/0/9 |

BEL and Britannia ran last and were hardly affected, but one answer more is within chance. Choosing them after seeing the result is also not a fair test. Claude graded both runs and wrote the repairs.

## What the run did show

- **An outage is not noticed.** Karur Vysya was saved as "done" with 17 of 18 questions blank, and still got a written story. Causes in the code:
  - `DuckDuckGoBackend.search` returns `[]` for "No results found.", which the library also seems to say when its search engines time out. So an outage looks like finding nothing.
  - `team.research` sees an outage only when every search of an analyst is marked failed. One empty answer hides it.
  - Failed searches use up the analyst's web limit.
  - Nothing sets a least number of answers for a report to count as done.
- **Repairs seen working:** BEL order book marked 0, not +2. Eicher's 4.5 against 0.45 million told to the reader. Sun Pharma's report said to lack its accounts. No page ids shown in the answers. No unrelated sentence copied into a clean-record answer.
- **Repair with a leak:** BEL objection 1 is a bare valuation list. `only_valuation` let it through because "last four quarters' profit" counts as a word on the business.
- **News searches:** not proved. BEL's order of the same day was found, but not the lost fighter bid of 8 December. Britannia's marketing chief's exit was on a cited page and still left out.
- **Not tested:** the newer-quarter rule, as Karur Vysya had no results page.

## Wrong answers, all Eicher

- `cash_backed`: gives the cash flow of VE Commercial Vehicles, the joint venture, as Eicher's own. Its accounts are printed in the same annual report (p397). Eicher's figure is Rs 4,804.84 crore. `advantage` has the same fault (6,933 exported units are trucks).
- `news_flow`: "78 days" of stock against "34 weeks". The cited page lost its dashes: it is 7-8 days against 3-4 weeks, as the same page says elsewhere.
- `expansion`: 4.5 million again. The reader is warned in the gaps, but the answer stands.

## Next

1. Free: tell an outage from finding nothing, do not charge failed searches to the limit, and mark a company as failed (it can be retried) when search was down and most questions are blank.
2. Free: the joint-venture accounts, the lost dashes, the valuation leak.
3. Paid, only once a free test shows search is healthy: run Karur Vysya, Sun Pharma and Eicher again, about $0.35. Needs the user's yes.
