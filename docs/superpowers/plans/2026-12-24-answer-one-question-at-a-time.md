# Collect first, then answer one question at a time

**Status:** proposed, not built. Haiku only.

## What the graded reports show

23 Haiku reports of six companies, 414 answers: 254 right, 76 flawed, 12 wrong, 72 blank. Rebuild the second part free with `evals/why.py`.

- **It is unsteady, not unable.** Of 108 company and question pairs, 30 were right in every run, 60 in some, 18 in none. 90 were right at least once.
- **The evidence is usually there.** Of 142 failures (without the run spoiled by the search outage), 80 can be compared with a right answer of another run. In 67 the figures of that answer were already on pages the failed run had. In 9 they were not; in 4 only some were. This says the figures were on some page, not that they were easy to find.
- **The same questions fail:** cash_backed 65%, industry_future 65%, management_delivery 61%, clean_record 61%, news_flow 57%. guidance and competition 13%.
- Documents help less than expected: 57% right with none, 70% with all three.

Repairs so far each treated one kind of bad answer after it was written. The cause is earlier: one analyst handles up to six questions, many tools and hundreds of pages in one conversation.

## Experiment ($0.18 and 21 seconds, after a first attempt that crashed)

Every question of six saved reports was answered again, alone, from the saved pages, with a list of what a full answer must hold. The old answers had 70 of 108 right.

- 55 settled, 53 left blank. For 38 of the 45 blanks the old method had answered, the reader was not shown all the pages the old answer rested on. One fixed search of the pile is not enough.
- Where the old answer had failed and the new one answered (18), about 11 were now right. Where the old one was right, about 3 became worse. A quick reading by Claude, not a full grading.
- So: new answer where there is one, old answer where not, gives about 78 of 108 (72%, from 65%). Estimated on the reports the idea came from.

## Plan

1. **Code answers what is arithmetic.** `cash_backed` from Yahoo's cash flow and profit by year, which the web app already fetches for other pages. Lenders keep their own rule.
2. **Analysts only collect.** Their saved answers become drafts, with the pages they rest on.
3. **One reader for each question** gets the draft, the draft's own pages, and the best other passages, with the list of what a full answer must hold. It keeps the draft when it can prove nothing better.
4. **Fixed searches for the questions that fail most:** industry forecast, earlier targets, disputes, the largest news.
5. **A lab in place of full runs.** Steps 1 to 3 are tried on saved pages, in under a minute, for about 20 cents. A full run only when the lab shows a clear gain.

**Stop rule, set before building:** at least 80 of 108 right in the lab, fully graded, and no company worse. If it stays below, the design is wrong, and the choice is then a dearer model for the final answers only, or showing fewer questions.

**Not promised:** all 18 right. 18 pairs were never right in any run, some because a company's papers cannot be downloaded.

## Update, same day: better search, same answers

Search changed in `knowledge.spread` and `closing.evidence`; measured free with `agents/picks/evals/retriever.py`. A cited page is shown for 84% of 271 real answers, from 66%; all cited pages for 39%, from 23%.

The experiment was then repeated ($0.26, 30 seconds). **The answers did not get better.**

- 54 of 108 blank, against 53. 14 questions answered the first time are blank now and 13 the other way round.
- 48 of the 54 were left open by the reader itself; 6 were refused by the code's proof check.
- Of the 45 blanks the old method had answered, 12 had every page of the old answer in front of the reader, 26 some, 7 none.
- Of 16 answers where the old one had failed, about 9 are now right. About 4 of 38 became worse (a mark against its own evidence, "wait, let me state precisely" left in the text). Together with the old answers: about 75 of 108, against about 78 the first time and 70 before. A quick reading by Claude, not a full grading; 75 and 78 are not a real difference.

So search was a real fault but is not what holds the answers back now. The reader starts from nothing and gives up too easily. Step 3, where it starts from the analyst's draft and the draft's pages, has not been tested yet; the stop rule applies to that test.

## Draft-first test, same day: target missed

`picks_agent/edit.py` (the draft, its pages and the best others; a change must be proven and win a blind comparison both ways round) and `picks_agent/cash.py` (cash against profit by code). $0.33, 31 seconds. All changed answers graded; grades in `agents/picks/evals/grades/draft-first-2026-12-24.json`. Neither file is used by the pipeline yet.

- **72 of 108 right, from 70. Target: 80, and no company worse.** Eicher went from 14 to 12. A lenient reading of the doubtful ones gives about 80, but Eicher is worse on that reading too.
- 12 answers became right, 10 stopped being right. Blanks fell from 10 to 4, but four of the five answers the editor filled in were poor: nothing had been there to find.
- 41 of 67 new answers spoke of "the draft" to the reader, a fault of the instructions. Code now removes such sentences; the grades are after that, and some answers lost their main fact with them.
- New faults are claims in words that the figure check cannot see: "funded from internal resources", a "qualification" by an auditor, an unmodified opinion that is not on the page cited. The pipeline's later checker was not part of this test and might catch some.
- The blind comparison let through 10 changes for the worse. Haiku judging Haiku is not enough of a guard.
- Cash by code: 6 of 6 right, from 4 of 6, free.

The stop rule applies: no more repairs of this kind.

## What was done instead (24 Dec 2026, no AI spending)

- The score counts only `latest_results`, `guidance`, `competition`, `order_book`, `current_driver`, and `cash_backed` when code worked it out. The other 12 are shown as "Less certain". Rules: spec section 11.
- `cash.py` is in the pipeline (`steps.py` team and check); the web app sends `cashYears`. Checked on live Yahoo figures: Eicher +1 (89% of profit became cash), Infosys +2 (114%). Not yet seen in a full paid run.
- `edit.py` missed its target and is not used.
- Saved reports under the new rule: INFY 53 to 52, PREMIERENE 53 to 47 (wait to skip), EMMVEE 67 to 72, HEXT 57 to 60, IIFL 46 to 49, CGCL 67 to 65.
- Caution: the five were chosen on the same six companies the 82% was measured on, so expect somewhat less on new companies.
