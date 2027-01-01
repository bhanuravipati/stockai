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

## After the search: reading and proof (same day, later)

Tracing CDSL and Groww showed the page was usually found and the answer lost afterwards. One wrong figure had got through: CDSL's quarterly profit as Rs 129 crore (printed: 173.30), read from a chart line without a name.

- `periods.py`: "All amounts in crore" is no longer taken as a chart's name. Page text is read again once (`parser.py` 5, `documents.py` -4).
- `check` in `knowledge.py`: a nameless chart value proves nothing; a longer line needs two shared words for one figure; a figure may stand a few lines from its nearest name; a change, percentage or total is accepted when code works out the same; sales and turnover count as revenue, PAT as profit after tax.
- The reader answers the parts it can and names the rest (`missing`), which alone is searched again. "Not found" shows the closest printed lines.
- A reader that gives no answer object no longer stops the analyst.

| | Before | After |
|---|---|---|
| Sentences with figures kept (`evals/proof.py`, free, only answers that had lost a part) | 54% | 57% |
| Wrong figures let through there | 16% | 11% |
| `answers.json`, 20 questions, one paid run each | 16 right | 20 right |
| `parts.json`, 14 questions of several parts | mostly "not found" | 10 right, 2 partly, 1 silent, 1 marked wrong |

- The answer marked wrong (Groww pledges) says truthfully that no pledge is printed; the key wanted silence.
- `capri-bad-loans` counts as right but also holds a misread slide (gross 0.5%, net 0.8%) beside the right 1.2%.
- The second search for a missing part ran 14 times and found something 5 times. The 20 questions read 312,000 tokens, against 211,000 in the first check of 20.
- Slides whose numbers and names are drawn apart (Groww's highlights) are still the weakest spot.

## The full run after that, and five fixes (same day)

CDSL and Groww again (`cdsl-groww-reading-2026-12-29`, 3.40 million tokens read, 2.97 before). Lookups that found nothing: 16 of 107, from 19 of 105. Of the 11 answers that move the score, 7 were right, so the reports were not better. Scores: CDSL 55, Groww 72; the second is not to be relied on, as part of the rise is a neutral answer that went blank.

| Mistake | Fix |
|---|---|
| Groww's summary said its users were falling; the figure is the whole NSE's, and another part of the same report said so | `said_of_all`, `not_said` and `say_whose` in `guards.py`: a figure one part marks as the industry's is refused in the summary and marked in the objections |
| CDSL's "new accounts" were another chart's figures (issuers or ISINs) | `misnamed`: both names beside a slide's figures must share a word with the sentence |
| CDSL counted as a lender, so its cash went unmarked | `says_little` in `cash.py`: outside banks, credit firms and insurers, the years themselves tell |
| Nearly every answer named a missing detail and cost a second search | the reader's instructions, and `_worth_asking` |
| Groww's answer on competition was refused whole | `set_aside` keeps "gives no ..." and ", so pressure is feared" from the checker |

Replayed free on 62 saved runs: `misnamed` fires on two answers, both truly wrong; the industry rule on Groww alone. `_worth_asking` alone would have saved 15 of 69 second searches, and 4 of those 15 had found something; what the new instructions add is not measured. Whether the checker now keeps Groww's answer is not measured either.

## Zen and Sigma, before the search work and after the five fixes (same day)

Runs `55ceca78...` and `zen-sigma-fixes-2026-12-29`, same inputs. The 12 answers that move the score were checked by hand by the same rules, not blind.

| | Before | After |
|---|---|---|
| Fully right | 9 of 12 | 9 of 12 |
| Lookups that found nothing | 13 of 101 | 6 of 104 |
| Blank answers of 36 | 2 | 0 |
| Second searches | 17 | 67 |
| Tokens read | 2.49 million | 3.45 million |
| Score | Zen 65, Sigma 62 | Zen 66, Sigma 62 |

- Partly right now: Sigma's latest results (a standalone 1382% from a web page, where another page gives 156%, and no group figure for a year earlier), Sigma's competition (a fall in margin from one quarter to the next given as FY26's), Zen's order book (the yearly change, 692 to 1,336 crore, is missed both times).
- New and right: the debarment of a Zen subsidiary, missed before. It moves no points.
- The instructions and `_worth_asking` hardly cut the second searches (76 of 107 lookups on the run before).

## Still open

- The three checks add up to three small calls a company (six with a second search).
- Broad questions still get all their pages only 39% of the time. Asking a fixed list of narrow questions first is an idea for later.
- Customer concentration and promoter pledges are often not printed in an annual report.

## Right number, wrong account: what others found, and four changes (29 December 2026)

The Zen and Sigma run left one kind of mistake: the figure is on the page, but belongs to the parent alone, to one quarter, or stands without the year before.

**What others found**

- [NumTrace](https://arxiv.org/abs/2610.34887) checked three leading finance agents on US filings. Over 91% of figures were copied correctly on each type of filing tested; 67.5–81.8% of the failing claims were a right figure tied to the wrong company, item, period or unit. It checks value and meaning apart. It measures the fault and does not fix it.
- [Calibrated Answer Repair](https://arxiv.org/abs/2611.05166): an open "check your work" damaged 6.7% of what was already right. Pointing at the exact line and allowing only a small edit damaged 2.1% and recovered more (14.6% against 8.1%). Three small open models, English benchmarks.
- [FinGround](https://openreview.net/forum?id=U9ZRWo210y) splits an answer into claims, checks each kind its own way and rewrites only the failing ones: 68% fewer unsupported claims than its strongest baseline on the same pages. Read as a summary only.
- A [developer's write-up](https://dev.to/bhattaraisubaleng/hybrid-rag-system-over-sec-filings-2gj8) on US filings keeps figures in tables labelled by length of period, and takes consolidated totals by default. No before/after accuracy given.
- [Stop-RAG](https://arxiv.org/abs/2510.14337) and [Sufficient Context](https://openreview.net/forum?id=Jjr2Odj8DJ): more searching costs more and can distract; whether to search again should depend on whether the question is already covered.
- NSE and BSE publish [results as tagged data](https://www.nseindia.com/static/companies-listing/xbrl-information). That would give the period and basis with every figure, which is the lasting cure. Not built: it needs a source we may use automatically, or a file the person adds.

**What changed** (`basis.py`, `_worth_asking` in `knowledge.py`; no AI, marks never change)

1. The latest quarter: a yearly growth given for the parent alone gets the whole group's figures beside it. A growth that the page's own figures contradict is replaced, or said to be in doubt.
2. "from A to B in FY26", when the page lists it among quarterly changes and nothing yearly, becomes a change from one quarter to the next.
3. The order book a year earlier is read from the company's chart, only when the report's words prove which bars are the newest two years.
4. A second search for a part still open needs a main fact that the question asked for.

**Replayed free on 64 saved runs:** three hits, all the known mistakes, no false one. The rules were written from those same mistakes, so this shows they do no harm; it does not show how many new ones they will catch. Tables are read only on pages whose title has the company's name, not its ticker alone.

**Second searches:** in four runs (Zen, Sigma, CDSL, Groww) 134 were made, and three brought a page that an answer cited and no other question had found (an estimate: the log does not mark which pages came second). The new rule keeps 71 and two of the three; the one lost was a detail of related party amounts. The saving in tokens is not measured.

## Which RAG techniques help here (29 December 2026)

One technique switched at a time on the 134 labelled questions. No AI, no pipeline code changed. "Shown" = the passage with the answer reached the reader. Today: 115.

| Technique | Shown | Gained / lost | Verdict |
|---|---|---|---|
| One query (the question only) instead of several | 102 | +8 / -21 | keep several queries (RAG-Fusion) |
| Fusion k = 60, the course's value, instead of our 10 | 109 | +0 / -6 | keep 10 |
| No glossary of report words | 97 | +0 / -18 | keep: the strongest part |
| No choice of document kind (routing) | 105 | +0 / -10 | keep |
| Passages of 2,500 characters | 104 | +2 / -13 | no |
| Passages of 800 (26 shown) | 117 | +9 / -7 | not alone |
| **Two sizes: 14 of 1,500 plus 9 of 700, one whole page** | **120** | **+5 / -0** | best without AI; 6% less text than today |
| 20 passages, one whole page | 119 | +4 / -0 | 16% more text |
| Words fed back from the best results | 109-111 | +2 / -6 to -8 | no |
| Two rounds of search, no AI between | 113 | +4 / -6 | no |
| Small embedding model (MiniLM) beside BM25 | 112-116 | about even | no clear gain |
| HyDE beside the phrases / in place of them | 124 / 126 | +10 / -1, +13 / -2 | see below |

**HyDE.** Tried on 60 plain-word questions. The imagined passages were written by hand, by someone who had seen some of the answers, so this is a best case. It helps by turning plain words into report words.

**The AI already does that.** 25 of the 134 questions have search words the model itself wrote in a recorded run (`big-1.json`). With the test's own words 23 of 25 were shown; with the model's, 25 of 25. The labelled words ("outside book checkers") are harder than what the model writes, so the 115 understates real use, and gains measured on it, HyDE's above all, may not appear in a run. 25 is a small sample.

**What others found.** [Better Together](https://aclanthology.org/2026.emnlp-industry.143.pdf): over a strong pipeline a single rewriting method adds little (0.2 to 3.7 points); joining different ones helps on hard company data and can hurt elsewhere. [When do expansions fail](https://aclanthology.org/2024.findings-eacl.134.pdf): expansion helps weak retrievers and generally harms strong ones. Both read as summaries.

**Not tested:** a reranking model and strong embeddings (Harrier was too slow for this laptop, Voyage waits for a key), RAPTOR, ColBERT.

## The closing step refused true answers (29 December 2026)

In 49 saved company runs it was asked 188 questions, about four a company: 90 settled, 79 still open, 19 answered but refused as "not proved" (16 different texts).

**Cause.** Every figure had to be printed on a page. So "the last 90 days" from the question, "from 200 to 160, down 20%", and "6,171.53 lakh (61.7 crore)" cost a whole answer. The reader of the analysts' questions already allowed sums; this step and the edit step did not.

**Change** (`closing.py`, `edit.py`). A figure is also proved when it is in the question, is one of the company figures we gave the reader (1,000 or more only), follows from printed figures in the same sentence, or is the same amount in another unit. A wrong sum or unit is still refused. The log now has `unproved`, the reason.

**Replayed free on the 16:** four now have every figure proved (Groww and Sigma news, Sigma latest results, BEL conduct). Two had every figure proved before and were refused for another reason that was not logged. Quotes were not saved, so the replay checks figures only and does not show that the four would have been accepted.

**Correction.** The "figures of the answer shown 58%" in `evals/retriever.py` replays this step's search over answers that were mostly written by the analysts. It is not the share of figures missing from this step's own answers.

**Open.** `management_delivery` is the question most often left blank (17 of the 79). It needs a promise made earlier and its result, so probably an older call or report.

## The results file filed with the exchange (29 December 2026)

Sales, profit and growth of the latest quarter were read from PDF tables, where the quarter, the year and "group or parent" are easy to mix up. The XBRL (.xml) file a company files with NSE or BSE tags each figure with its period and says whose accounts it is.

**Built.** An optional slot, "Results data file", two files a company. `results_file.py` reads it by code: the quarter, consolidated or standalone, sales, income, profit before tax, tax and net profit, in crore. It writes one page the readers can search and cite, with a table `basis.py` checks answers against. Growth is worked out by code, and only from a file of the same quarter a year earlier on the same basis. Left out: a segment's figures, and anything given twice with different values. A file with a DTD or entities is refused.

**Where the format came from.** [nse-xbrl](https://github.com/innerkorehq/nse-xbrl) (its sample file), [jugaad-xbrl](https://pypi.org/project/jugaad-xbrl/) (amounts are full rupees), [the bank and insurer names](https://github.com/Pareshking/NSE-BSE-Insider-Tracker/pull/310), [where to download](https://www.tigzig.com/vigil/india-xbrl-filings). The name differs by layout (banks: `InterestEarned`, `ProfitLossForThePeriod`); prefixes differ too, so only the last part of a name counts.

**Not proved yet.** No file downloaded from NSE or BSE has been read: the tests use files we wrote in that layout. Unknown: whether a real file also holds the year-ago quarter (it is used if so). Insurers' names were taken from that pull request, not from a file.

## A hundred questions with known answers (29 December 2026)

`evals/hundred.py` and `evals/hundred.json`. The older sets (20 and 14 questions) were too small to tell a fix from luck. This one has 100 questions on 22 companies, with the answers read from the saved pages and written down before any run: 70 for tuning, and 30 held back on six companies the 70 never touch (BEL, Britannia, Eicher, Coforge, Tenneco, Oberoi). Those six were in earlier test runs of ours, so they are new to this test, not to the project.

- Only the answer's own sentences are graded, in any unit. The older grader also read the quotes, so a wrong answer beside the right table could pass; scores from the two are not comparable.
- The parent's figure given as the group's is wrong, not partly right. Six questions have no answer in the documents, and silence is right there.
- `BEFORE AFTER` lists what a change fixed and broke, and how often luck alone would do that.
- `check` proves every answer is on its named page. Claude wrote the questions and answers from those pages; no one else has reviewed them.
