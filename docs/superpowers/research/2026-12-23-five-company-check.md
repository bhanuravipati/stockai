# Five-company check after the fixes, 2026-12-23

One paid Haiku run on the five weakest companies of the [ten-company check](2026-12-23-ten-company-check.md), after its five fixes. Same input, same definitions of right, flawed, wrong and blank. 12 minutes, 5.71M tokens in and 0.26M out, about $0.70.

Rerun the scorecard free, from `agents/picks`: `PYTHONUTF8=1 .venv/Scripts/python evals/report.py eval-5-2026-12-23 eval-10-2026-12-23`. Grades: `agents/picks/evals/grades/eval-5-2026-12-23.json`.

**Limits.** Claude graded both runs and also wrote the fixes, so this is not independent. Five companies, one run each: small differences may be chance (only 58% of marks were the same in both runs). "Before" document kinds count another company's report; the true figure is 6/20.

## Scorecard

| Metric | Before | Now |
|---|---|---|
| Right, of all questions | 55/95 (58%) | 55/95 (58%) |
| Right, of those answered | 55/72 (76%) | 55/81 (68%) |
| Right or flawed, of those answered | 66/72 (92%) | 78/81 (96%) |
| Wrong, of those answered | 6/72 (8%) | 3/81 (4%) |
| Answered (coverage) | 72/95 (76%) | 81/95 (85%) |
| Figures found on a cited page | 267/277 (96%) | 288/298 (97%) |
| Objections right | 16/19 (84%) | 13/20 (65%) |
| Document kinds found, of 4 each | 7/20 (35%) | 10/20 (50%) |
| Lookups that returned an answer | 104/181 (57%) | 130/209 (62%) |
| Tokens a company, in / out | 968,545 / 45,057 | 1,142,314 / 51,984 |
| Cost a company, without briefs | $0.119 | $0.140 |
| Same mark in both runs / opposite sign | | 39/67 (58%) / 3/67 (4%) |

| Company (right/flawed/wrong/blank) | Before | Now |
|---|---|---|
| BEL | 9/4/1/5 | 13/4/0/2 |
| BRITANNIA | 11/1/0/7 | 12/6/0/1 |
| EICHERMOT | 14/1/2/2 | 14/2/2/1 |
| KARURVYSYA | 10/2/3/4 | 8/5/1/5 |
| SUNPHARMA | 11/3/0/5 | 8/6/0/5 |

Fewer blanks and fewer wrong answers, but the extra answers are mostly flawed. The number of right answers did not move.

## Did each fix work?

| Fix | Verdict |
|---|---|
| Refuse another company's documents | Worked. Sakthi Finance's report was refused. Nothing replaced it: the bank's site answers 403. |
| Keep a document found while looking for another kind | Britannia and BEL now have annual reports; blanks fell from 7 to 1 and from 5 to 2. |
| Compare the parts of the report (`agree.py`) | Not good enough. Five notes: one useful (BEL `advantage`), three repeats or not needed (BEL `news_flow`, `order_book`, Sun `clean_record`), one harmful (Eicher `clean_record`: an unrelated sentence with a false figure). It missed four real clashes, listed under gap 3. |
| No link to the company, no mark (`no_effect`) | Used three times, harmful once. In all three the team had written a link; the checker cut it without recording the cut, then the rule told the reader "the pages do not say". Britannia's own pages do say it. |
| Answer must be on the subject (`off_subject`) | No off-subject answer to its two questions this time. It does not cover the other questions (gap 2). |

## Wrong answers

- **KARURVYSYA** `latest_results`: gives October-December 2025, marked +2. The September 2026 quarter (profit Rs 788 crore, up 37%) is on pages its other answers cite.
- **EICHERMOT** `expansion`: new plant "adding 4.5 million a year". It is 0.45 million; its own `latest_results` says so. The call misspeaks on p11 and corrects it on p12.
- **EICHERMOT** `clean_record`: the comparison step pasted that false sentence into the answer on legal trouble.
- **SUNPHARMA** objection 4: says the Organon deal is still pending. The earlier run found company pages showing it closed on 11 December 2026.

## The gaps, by size

26 of 81 answers were flawed or wrong.

1. **Freshness: 9.** Five out of date, four missing important news. Sun Pharma: none of the pages this run saved report the deal's closing. BEL: the Rs 15,000 crore fighter bid lost on 8 December is on a saved page (s328), but not in the news answer or the objections. Britannia: the marketing chief's exit is only in an objection. Nothing makes the news step look for the last 30 days, or makes it compare the dates of its pages.
2. **Mark or answer does not fit the question: 10.** Four marks go against their own evidence (BEL order book +2 while it fell from Rs 73,882 to 68,717 crore in six months). Three answer another question, one judges management on side targets, one rests on a broker-style note, one is about other banks.
3. **Reading and joining facts: 4.** Not caught by the comparison: Eicher 4.5 against 0.45 million; Karur Vysya's old quarter against the new one, gold-loan cap 35% against 32%, and 2 branches opened against 20. Also Britannia "no capacity found", though p19 of its annual report names two new lines.
4. **Harm from the new steps: 2.** Britannia `india` and Eicher `clean_record`, above.
5. **Wording: 1.** An internal page number ("s215") was shown to the reader.

14 of 95 were blank:

- `crowd_mood`: 5 of 5, and 10 of 10 in the earlier run.
- The two companies with missing documents: 8 (two or three of these ask about the industry, which a document may not have answered). Karur Vysya had none (4). Sun Pharma's "annual report" is only the board's report, without the accounts or the auditor's opinion, and it had no call transcript (4); 32 of its 54 lookups found nothing.
- Search budget: 1. BEL `clean_record`: the search limit came before the question was searched.

Objections fell from 84% to 65% right: two give a figure that is not on the page they cite, two are valuation lists rather than objections, one is out of date, one is not tied to the company, and one cites the wrong page.

## What to do next, in order

All but the last can be built and tested free on the saved runs.

1. Repair the two new steps. Record every cut the checker makes; when a link was cut, say the effect was not confirmed, not that no page has it. Let the comparison add a sentence only when it is about the same thing, and never a repeat.
2. Freshness: a fixed "last 30 days" search for each company, and code that compares periods, so an old quarter cannot stand when a cited page has a newer one.
3. Hold a mark to its evidence with code where figures allow it (order book lower than before cannot be +2), and refuse objections that are only valuation figures.
4. Accept an annual report only when it has the accounts; otherwise keep looking and say it is partial. Where a site refuses us, ask the user to upload.
5. Strip internal page numbers from reader text.
6. `crowd_mood`: remove it, or keep it. Needs the user's decision.
7. A second paid run on the same five, about $0.70, to measure the result. Needs the user's yes.

**Steps 1 to 6 are done** (crowd mood removed, as the user decided): `docs/superpowers/plans/2026-12-23-five-company-repairs.md`. Step 7 was run, but a search outage spoiled it: [second run](2026-12-23-five-company-check-2.md).
