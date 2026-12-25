# Ten-company accuracy check, 2026-12-23

One paid run on Claude Haiku with no fixes during it. Every answer and objection was compared with the page text it cites, by Claude (not an independent expert). It measures whether reports are accurate, not whether shares do well. Saved run: `agents/picks/runs/eval-10-2026-12-23`.

Right = true, current, and answers the question. Flawed = true facts that are old, misread in part, scored against their own evidence, or missing the main point. Wrong = false, about another company, or not an answer.

| Company | Right | Flawed | Wrong | Blank |
|---|---|---|---|---|
| KARURVYSYA | 10 | 2 | 3 | 4 |
| SUNPHARMA | 11 | 3 | 0 | 5 |
| EICHERMOT | 14 | 1 | 2 | 2 |
| BRITANNIA | 11 | 1 | 0 | 7 |
| BEL | 9 | 4 | 1 | 5 |
| ULTRACEMCO | 13 | 3 | 0 | 3 |
| OBEROIRLTY | 15 | 3 | 0 | 1 |
| APOLLOHOSP | 14 | 3 | 0 | 2 |
| CGCL (repeat) | 15 | 1 | 0 | 3 |
| IIFL (repeat) | 13 | 2 | 0 | 4 |
| **Eight new** | 97 | 20 | 6 | 29 |
| **Two repeats** | 28 | 3 | 0 | 7 |
| **All ten** | 125 | 23 | 6 | 36 |

Blanks by question: crowd_mood 10, world 4, management_delivery 4, governance 4, policy 3, cash_backed 3, clean_record 2, industry_future 1, india 1, demand 1, order_book 1, expansion 1, vision 1.

## Wrong answers

- **KARURVYSYA** `cash_backed`: Sakthi Finance's cash flow and profit, not the bank's (annual report p90 of the wrong company)
- **KARURVYSYA** `governance`: Sakthi Finance's auditor and tax disputes (p77, p125 of the wrong company)
- **KARURVYSYA** `advantage`: Describes Sakthi Finance's branches (p33 of the wrong company)
- **EICHERMOT** `expansion`: Gives truck-export sales; the capacity plan (1.65m to 2m motorcycles, new plant) is what was asked and was in the call (p7, p11)
- **EICHERMOT** `vision`: Says the new plant adds 4.5 million units a year; it is 0.45 million (misspoken on call p7 and p11, corrected on p12)
- **BEL** `clean_record`: Asked about trouble with regulators or courts; gives half-year sales and profit, and scores it +2 (call p3)

## Flawed answers

- **KARURVYSYA** `clean_record`: Consumer case shown as a claim against the bank; the bank had won and was asking for its own Rs 79.35 lakh deposit back
- **KARURVYSYA** `india`: Marks the rate rise -1 without saying how it affects the bank, whose own interview links rate rises to margin gains
- **SUNPHARMA** `clean_record`: Says the US settlement amount is not disclosed; it is Rs 922.7 crore, stated elsewhere in the same report
- **SUNPHARMA** `vision`: Rests on a May 2025 plan for a year that has ended
- **SUNPHARMA** `guidance`: Gives guidance for FY26, which ended in March 2026
- **EICHERMOT** `industry_future`: Lists only risks, yet scores +1
- **BRITANNIA** `news_flow`: Repeats the results; misses the marketing chief's resignation (27 Nov) shown on a page it cites
- **BEL** `news_flow`: Misses the Rs 15,000 crore fighter bid lost on 8 Dec, which its own objections report
- **BEL** `order_book`: Scores +1 and says no year-earlier comparison; a page in the same report says the book is 7.7% smaller
- **BEL** `india`: Rate and inflation facts only; no link to the company, scored -1
- **BEL** `industry_future`: Describes past reforms, not the future
- **ULTRACEMCO** `advantage`: Dates new capacity to September 2025; it was September 2026 (call p4)
- **ULTRACEMCO** `vision`: Says no money figure is given for growth; Rs 13,779 crore was approved on 14 Dec, as its own news answer says
- **ULTRACEMCO** `competition`: Uses price falls from late 2025; prices rose 7-10% in October 2026 in the same report
- **OBEROIRLTY** `management_delivery`: Calls targets for 2030 'missed' in 2026; says little about business promises
- **OBEROIRLTY** `order_book`: Uses last year's bookings (Rs 5,447 crore); the first half of this year was Rs 10,200 crore against Rs 2,938 crore
- **OBEROIRLTY** `vision`: Reports an 'FY28 target' that does not exist; the reply was about one project's sales (call p5)
- **APOLLOHOSP** `clean_record`: Treats the 12 October hearing as still to come
- **APOLLOHOSP** `guidance`: Says there is one forward target; misses the 20% hospital growth guidance given elsewhere in the report
- **APOLLOHOSP** `india`: Lists rising inflation and rates, yet scores +1 with no reason
- **CGCL** `india`: Scores -1, but its own figures show a rate rise helps (Rs 626m gained, Rs 522m lost)
- **IIFL** `news_flow`: Misses the Rs 9,292 crore tax notice and the 12.3% share fall two days earlier
- **IIFL** `expansion`: Gives capital ratio and shrinking microfinance, not expansion plans

## Objections

Right / flawed / wrong, new companies: 25 / 5 / 1; repeats: 8 / 0 / 0.

- **KARURVYSYA** objection 3: Sakthi Finance's tax disputes
- **KARURVYSYA** objection 2: Mostly good news, not an objection
- **BEL** objection 4: Repeats guidance, not an objection
- **OBEROIRLTY** objection 2: Last year's bookings, now out of date
- **APOLLOHOSP** objection 1: Hearing date already passed
- **APOLLOHOSP** objection 3: A target, not an objection

## Our own checker

It deleted six claims. Three deletions were fair (UltraTech `world`: a crude price on no cited page; Britannia `clean_record`: 'no trouble' not shown by the pages; Karur Vysya objection 1). Three were too harsh: Eicher `governance` (one unsupported phrase removed a mostly right answer), IIFL `clean_record` (the Rs 9,292 crore tax notice is real, but weak pages were cited; an objection still reports it at the top severity), IIFL `policy` (facts right, only the judgement disputed). It did not catch any of the six wrong answers.

## Causes, most serious first

1. **Another company's report was used.** Sakthi Finance's annual report names Karur Vysya Bank on page 2, among other companies. `_is_company` in `documents.py` accepted that. The address is now remembered in `cache/documents/found/KARURVYSYA.json`, so the next run would use it again.
2. **Right documents were found and refused.** Britannia's own annual report (its opening pages do not name the company in readable text) and Sun Pharma's 4 Nov 2026 call transcript on the NSE site (it came up in the shareholding search and was judged only as a shareholding file). Sun Pharma ended with no documents. Company sites also refused downloads (403) for Karur Vysya and Apollo.
3. **Parts of a report disagree.** Newer facts in one answer are not used in another (Oberoi, UltraTech, Sun Pharma, BEL, Apollo, IIFL). `overlooked.py` covers only loan and order books, and a few targets.
4. **Answers that do not answer the question** pass (BEL `clean_record`, Eicher `expansion`).
5. **Economy scores without a reason** for this company (`india` in four reports).
6. **One bad phrase deletes a whole answer** (Eicher `governance`).
7. **`crowd_mood` was blank for all ten.**

Cost: 11.7 million input and 0.49 million output tokens, about $1.42; output tokens of the industry briefs were not recorded. 29 minutes.

## Fixes made afterwards (2026-12-23, free, no AI)

Each began with a failing test. "Replay" means today's code over the saved files and answers of earlier runs.

| Cause | Fix | Checked by |
|---|---|---|
| 1 | An annual report must name the company on at least one in eight of about 24 pages spread through it (`_is_its_report`). Measured on nine reports: right ones 4 to 26 pages, wrong ones 1 at most. A remembered link that is refused is forgotten, so the Sakthi link clears itself on the next Karur Vysya search | Replay of all ten: Sakthi refused, nothing else lost |
| 2 | The same look inside accepts and dates a report with a picture for a cover. A job title before the name is not another company. A document of another wanted kind goes to that kind. Run-together file names are read | Replay: gained Britannia's FY26 report and Sun Pharma's Q2 FY27 call |
| 3 | `agree.py`: one more Haiku call reads the finished answers and objections together. Code accepts only words copied from another checked part; a mark never goes up. `overlooked.py` also finds a builder's later bookings | Scripted model for the first: **how well Haiku spots clashes is not yet known**. Replay of 366 answers for the second: finds Oberoi's Rs 10,199.57 crore |
| 4 | `clean_record` and `expansion` answers must speak of their subject, else they are sent back, then left open for the closing step (`off_subject`) | Replay of 366: flags four, BEL, Eicher and two IIFL, all about something else |
| 5 | A mark on `india` needs a sentence that ties the economy to sales, costs or loans, else 0 (`no_effect`) | Replay of 366: flags six, none with a link |
| 6 | When only the main fact fails, the proven rest stays if it is at least half, has a figure and answers the question; mark 0 | Test on Eicher's wording. The checker's verdicts on single parts were not saved, so not replayed |
| 7 | Not changed. Research: `2026-12-23-crowd-mood-sources.md` recommends dropping the question | |

Still open: company sites that refuse downloads (403: Karur Vysya, Apollo); Capri's `india` mark against its own net figure is only an instruction; the misspoken 4.5 million units at Eicher; old figures other than loan books, order books and bookings, unless another part of the report has the new one. The accuracy after these fixes is not known until a new run is graded.
