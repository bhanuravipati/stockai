# Testing the search of the documents (no AI, no credit)

The team answers from the pages the search gives it. If the right page is not found, no model can answer. So the search
is tested alone, on questions whose right page is known.

## Run it

From `agents/picks`:

| Command | What it does |
|---|---|
| `.venv/Scripts/python evals/pages.py check` | every answer is on the page named for it |
| `.venv/Scripts/python evals/pages.py` | tuning companies, with each miss |
| `.venv/Scripts/python evals/pages.py held` / `fresh` | companies not tuned on: totals only |
| `.venv/Scripts/python evals/pages.py all` | everything, saved to `pages_result.json` |
| `.venv/Scripts/python -m pytest tests/test_pages.py` | fails when the search finds fewer than before |

The documents are in `runs/`, on the computer that made them, not in git. Set `SEARCH_FROM` to a folder with an older
`picks_agent` to measure that one (`pages_before.json` was made so).

## The 260 questions

1. `pages_draw.py` draws pages with a fixed seed, never with our own search, and one line with a fact from each.
2. The line was read and a question written for it in everyday words (`pages_asked.json`). Unusable lines were left out.
3. `pages.py build` joins them into `pages.json` and adds other pages that print the same figure about the same thing (`also`).
4. The misses of the old and the new search were read. Nine questions got another page that gives the same answer (`pages_also.json`).

| Part | Questions | Companies | Use |
|---|---|---|---|
| tune | 113 | 10 | look at the misses, change the search |
| held | 92 | 6 | confirm only |
| fresh | 55 | 5 | asked after the first change and before the glossary was widened; confirm only |

## What is measured

- **shown**: the right line is in the text the reader is given. The number that matters.
- **first 1, 3, 5, 12**: a right page is among the first so many. **mrr**: 1 for first place, 1/2 for second, and so on.

## Limits

- The search gets the question alone. In a real run it also gets search words from the analyst and a second try, so it does better.
- The same author (Claude) wrote the questions, the answer key and the glossary. The questions of the held part were written before the
  glossary, but were known when it was widened. The fresh part was asked before widening too, also by the same author.
- It says nothing about whether the model then answers well: `hundred.py` does that, and needs AI credit.
- Older sets (`retriever.py`, `hundred.py search`) must be run after a change too.
