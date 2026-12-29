# Repairs after the five-company check

**Goal:** close the gaps in [the five-company check](../research/2026-12-23-five-company-check.md) that can be closed and tested free. No paid run. Haiku only.

**Method:** a failing test first for each repair, the whole suite after, then a free replay over the saved runs to see what each rule changes and whether it hits a good answer.

| # | Cause | Repair | Where |
|---|---|---|---|
| 1 | The checker shortens an answer and nothing records it | Save `shortened` in the check step | `steps.py` |
| 2 | "The pages do not say" is said when the checker cut the link | Say the link "was not confirmed", true in both cases | `guards.py` |
| 3 | The comparison pastes unrelated or repeated sentences | Code proves each clash: on the subject, not a sum already told, `denied` needs a denial, `later` a later date, `against` really bad news | `agree.py` |
| 4 | It misses one figure given ten times too large | Code finds it and tells the reader | `agree.py` |
| 5 | An old quarter stands though a page has a newer one | `later_result`, as `later_figure` does for the order book | `overlooked.py` |
| 6 | Big news of the last weeks is never searched for | Two fixed searches before the news analyst starts | `team.py` |
| 7 | An order book that shrank gets +2 | `earlier_bigger` caps the mark at 0 and quotes the earlier size | `overlooked.py` |
| 8 | Objections cite the wrong page, or only list valuation figures | Add the page that clearly has the figures; drop a list of ratios that compares with nothing. A figure on no page does not drop the objection: the replay showed good ones lost to changed units | `challenge.py` |
| 9 | A board's report passes as the annual report | Without accounts it is kept only if nothing better is found, and said to be partial | `documents.py` |
| 10 | Page ids shown to the reader | Taken out by code | `guards.py` |
| 11 | `crowd_mood` is always blank | Not asked; the other weights stay as agreed and are scaled | `questions.ts`, `score.ts`, `team.py` |

**Not covered:** answers that speak of another subject than their question (management judged on side targets, a yearly target given as the industry's future). Code cannot judge these safely.

## Result: all built, tested, and replayed free

443 Python tests in `agents/picks`, 135 in `agents/sentiment` and 348 web tests pass. The rules ran over 447 saved answers and 112 saved objections:

- Karur Vysya: the old quarter is replaced by Q2 FY27, Rs 788 crore. BEL: the shrunken order book is marked 0 in both runs. Eicher: 4.5 against 0.45 million is told to the reader. No other answer was touched by these three rules.
- Of the comparison's five added sentences, the useful one stays. At least three of the other four go; BEL `news_flow` goes unless the part it quotes was itself marked down.
- Only Sun Pharma's annual report, of 11, counts as lacking its accounts.
- Two objections (BEL, Karur Vysya) go as bare valuation lists.

The replay also found a cause nobody had listed: for "The Karur Vysya Bank Limited" the code looked for "The Karur", so no page was ever seen as about the bank. Fixed in `guards._named`.

**Not measured:** whether the two news searches find what was missed, and whether the share of right answers rises. Only a paid run can show that.
