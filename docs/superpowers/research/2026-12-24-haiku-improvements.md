# Getting more out of Haiku, 2026-12-24

The user chose to stay on Haiku and see whether its scores can rise. Company: IIFL Finance, 18 questions, same input each time. Graded by Claude, who knew which run was which. Table: `evals/one_company.py IIFL`; grades: `evals/grades/IIFL-by-run.json`.

| Run | Right | Flawed | Wrong | Blank | Objections right | Cost |
|---|---|---|---|---|---|---|
| Six older Haiku runs, average | 12 | 3.8 | 0 | 2.2 | 14 of 22 in all | $0.12 |
| Haiku with the repairs of 23 December | 15 | 2 | 0 | 1 | 3 of 4 | $0.12 |
| Haiku with those and today's changes | 14 | 3 | 0 | 1 | 3 of 4 | $0.14 |
| Sonnet with the repairs of 23 December | 17 | 1 | 0 | 0 | 3 of 3 | $2.62 |

**Today's changes did not raise the score on this company.** One answer up or down is within the spread of repeated runs (8 to 16), so this neither proves nor rules out a gain. One company cannot settle it.

## Changes

1. `models.py`: Haiku's own default is medium effort; now `high`.
2. `second_look.py`: a reader shown only question and answer says whether it fits; blank and unfit ones get a new search and one more try. Measured on saved answers ($0.07): caught 12 of 18 answers about something else, stopped 17 of 225 right ones. Asking it to mark the answer again was too noisy and was dropped (it differed on 96 of 225 right ones).
3. `guards.set_aside`: remarks on what was not found are kept from the checker, which refused them as unproved. They were in 11 of 14 refused or cut answers.
4. `closing.py`, `team.py`: a claim of Rs 1,000 crore or more left out of the news reopens that answer; a third fixed search looks for trouble.
5. `team.py`, `tools.py`: empty searches do not use the limit (four at most); a company is failed, not saved, when the web gave nothing and most answers are blank.
6. `guards.settle`: talk of the mark itself is taken out. Made after the last run.

## Seen in the last run

- The second look changed one answer (`guidance`) and stopped another (`advantage`), for which no better page was found.
- `world` was lost because the checker refuses a judgment ("tariffs barely reach its sales") as it refused the remarks above.
- `advantage` gives size and growth, not an edge. The comparison step pasted an unrelated result into `management_delivery`.
