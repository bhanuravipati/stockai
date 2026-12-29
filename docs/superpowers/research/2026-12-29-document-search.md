# Why the reports missed facts that were in the documents (29 Dec 2026)

Free checks only: saved runs, no paid call.

## What was wrong

1. **Analysts were fenced in.** The growth analyst never saw the annual report and the impact analyst never saw the call or the slides, and the second search stayed in the same documents. Of 307 "not found" answers in saved runs, 206 had a main document that was never searched; in 13 of 40 read by hand the answer was plainly there.
2. **The news analyst opens no documents.** "Latest results" cited the company's own files in 0 of 36 reports, "clean record" in 5 of 39.
3. **The figure check dropped true figures**: a PDF breaks one sentence over two lines, "margin 48.37%" was read as a date in March, and FY26 was not matched to 2026.
4. **Nobody asked about one-off profit.** Sigma's report says about Rs 260 crore of Rs 268 crore was one-off. Ours did not.

## What changed

- `knowledge.py`: the second search looks in every document; a document named in the question is searched at once; an analyst whose own documents are missing reads the others.
- `knowledge.py`: 14 places instead of 12, at most two a page, three pages whole instead of four. The closing step keeps four.
- `knowledge.py`: two lines count as one when the PDF broke a sentence, never for table rows; months are matched in full; FY26 is proved by 2026; words such as "during" are no shared subject.
- `team.py`: three more checks for every company (`one_off`, `penalties`, `latest_quarter`), and `TOLD` says which analyst reads which.

## Measured

| | Before | After |
|---|---|---|
| 134 labelled questions, page and line shown | 108 | 115 |
| 26 new ones on Zen and Sigma (`evals/defence.json`) | 23 | 24 |
| 13 answers that were in another document (`evals/elsewhere.json`) | 0 | 13 with question and words, 12 with the words alone |
| Characters read for each question | 21,356 | 21,593 |
| Closing step, figures shown | 58% | 58% |

The 13 were picked with the same search, so they say the fence is gone, not how often it will matter. CDSL and Groww, run that day on the old code, are the fairer test: of 23 document questions "not found", the new search shows a clear answer for 9 (read by hand); most of the others are not in the files.

## Tried and left out

From the Claude Cookbooks and the LangChain docs, read through Context7:

- **Page heading added to each passage** ("contextual BM25"): 109 or 110 of 134, but 21 of 26 new ones, down from 23.
- **English stemming**: 105 of 134.
- **Every document in the first search**: 100 of 134. Only the second search is wide.
- **A reranking service**: a paid outside call for each question.
- **Prompt caching for the reader**: its fixed part is only 2,215 characters, and a prefix is only cached above a minimum length for each model.
- **Remembering a failed question**: only 21 of 1,348 were repeats, and 3 of those were answered the second time.

## The paid check: CDSL and Groww again, same day, same figures

`runs/cdsl-groww-search-2026-12-29` against `runs/76093fd1-e8aa-4366-88c0-8be16429be61`. One run of each, so a changed answer can be chance.

| | CDSL before | CDSL after | Groww before | Groww after |
|---|---|---|---|---|
| Lookups "not found" | 10 of 59 | 7 of 56 | 14 of 61 | 12 of 70 |
| Questions left blank, of 18 | 1 | 1 | 2 | 3 |
| Claims the checker removed | 1 | 0 | 2 | 0 |
| Tokens read by the team | 1.17M | 1.18M | 1.25M | 1.42M |
| Score (worked out, not saved) | 54, wait | 57, wait | 67, top pick | 62, wait |

- **Better:** CDSL's latest results went from an old quarter to the right one (revenue +23.7%, profit +24.0%), though from the web. "Clean record" is answered for CDSL. The penalties check found a Rs 3 crore SEBI charge in its annual report, but no analyst used it.
- **Worse:** management's promises went blank for CDSL, news and the industry's future for Groww. Groww's Rs 5,000 late-filing penalty is no longer mentioned.
- **The new "latest quarter" check failed for both.** The right pages were shown (CDSL's call, page 4; Groww's highlights). The question asked for an operating margin, which neither prints, so the reader said "not found". Reworded since, not tried on a paid run.
- **The reader gives up on a question of several parts when one part is missing.** Three of Groww's own questions failed so with the figures in front of it. This is now the weakest step, not the search.
- **Groww's fall under 65 comes from judgement:** "order book" and "current driver" went from 1 to 0.

## Still open

- The three checks add up to three small calls a company (six with a second search).
- Broad questions still get all their pages only 39% of the time. Asking a fixed list of narrow questions first is an idea for later.
- Customer concentration and promoter pledges are often not printed in an annual report.
