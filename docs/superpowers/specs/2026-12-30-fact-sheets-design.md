# From the page to the answer: fact sheets

Approved in conversation on 30 December 2026: write this design, and start with the checker (part 1).

## Why

Of 54 answers by the best team so far (Haiku with Sonnet in four roles), 11 failed. Followed from page to report:

| Where the fact was lost | Answers |
|---|---|
| On a page the team collected, never in the answer | 5 |
| Written by the analyst, cut by the checker | 2 |
| Found by the reader, refused by the proof (fixed in `10efd51`) | 1 |
| Poor judgement of what matters | 1 |
| The document was never added | 2 |

So the search is not what holds the answers back. A wrong claim must still never pass: that comes before completeness.

## Approaches

1. **One writer with every page** (Cognition's advice). Fewest handoffs, but some 400 pages a company do not fit, and Haiku asked from the pages alone left half the questions blank (24 December).
2. **A last editor for each answer.** Tried on 24 December: 70 to 72 of 108. Dropped.
3. **Fact sheets (chosen).** Same team; what passes between them is the fact, its line and its page, not a retelling.

## Parts, in the order they are built

1. **The checker looks further before it cuts.** A sentence cut from an answer is looked for, by code, on every page the team read. When a page has its figures and its words, the checker reads that sentence once more against that page alone. Proven: it returns to the answer with the right page. A sentence the checker corrected is not a cut one and never returns. An answer refused whole returns only with its main fact, and never with a full mark.
2. **A check for gaps.** For each question, the facts a full answer holds (`HOLDS` in `edit.py` is the list in words, `musts.py` the ones read by code). What is missing though a page has it goes back to the analyst with the line.
3. **The sheet.** Analysts save facts (line, page, date) for each question, open to all five. Needs a paid test.
4. **One stronger writer** for each question, from its full sheet. Needs a paid test.

## Not goals

Better judgement of what matters, and documents nobody added. Marks do not change except as in part 1.

## How it is judged

Parts 1 and 2 are replayed free on saved reports: every sentence they would send back is read by hand, and wrong ones count against them. What the checker then says needs a live run, not made yet. Parts 3 and 4 stay only if more answers are right on the same three companies, and no company is worse.
