# Experiment log: Ready to Buy research

Every change of model or design we test goes here: what changed, what was held the same, the scores, the cost and the decision.
Newest experiment first. Graded answers are in `grades/`, recorded test answers in `recorded/`, full reports in `runs/` (this computer only).

## Best so far

| For | Setup | Why |
|---|---|---|
| Cheapest | All Haiku 5.5 | $0.10 to $0.21 a report |
| Best answers seen | All Sonnet 5.6 | 17 of 18 on IIFL, one run, older code, $2.09 |
| **Best value so far** | Haiku research + Sonnet orchestrator, challenger, checker and writer | **43 of 54 (80%)** on three companies, against 34 of 54 (63%) for all Haiku the same day; about $0.64 a report |

Current setting in `.env`: all Haiku. **Decision on Experiments 1 and 2: recommended to switch to the Sonnet setup; waiting for the user.**

## How a report is graded

18 questions a company. Each answer is read against the pages it cites:

- **right**: true, current and answers the question
- **flawed**: true but old, partly misread, marked against its own evidence, or missing the main point
- **wrong**: false, about another company, or not an answer
- **blank**: no answer

The main figure is **right out of 18**. Wrong answers matter more than blanks. Claude grades by hand; code counts sources, figures and cost.

## Experiment 3: Sonnet as the document reader (30 Dec 2026, not run yet)

**Question.** Does Sonnet 5.6 read the documents better than Haiku 5.5?

**Plan.** The 30 held-back questions of `hundred.json`, both readers, code at commit `59407af`, app settings (Haiku on high thinking). Haiku's earlier score on them: 26 of 30.

**Status.** Blocked: the Claude account ran out of credit, so all 60 calls were refused and nothing was charged. No result.

**Found on the way, free.** Some gaps blamed on reading are not the reader's. For CDSL's promoter pledges Haiku found the right answer ("no pledging of shares by the Promoter/Promoter Group") and the proof check in `knowledge.py` threw it out. For IIFL's targets, the figures were on a web page, and no call transcript had been added. A better reader fixes neither.

## Experiment 2: the same two setups on CDSL and Groww (30 Dec 2026)

**Question.** Does the gain in Experiment 1 hold on other companies?

**Held the same.** As in Experiment 1, but each company had its FY26 annual report, Q2 FY27 call transcript and presentation. Both setups ran at the same time.

| | CDSL: all Haiku | CDSL: Sonnet in four roles | Groww: all Haiku | Groww: Sonnet in four roles |
|---|---|---|---|---|
| **Right, of 18** | 10 | **16** | 11 | **12** |
| Flawed | 7 | 1 | 4 | 5 |
| Wrong | 0 | 0 | 1 | 0 |
| Blank | 1 | 1 | 2 | 1 |
| Points against the company, right | 2 of 3 | 3 of 4 | 4 of 4 | 4 of 4 |
| **Cost** | $0.17 | $0.62 | $0.15 | $0.59 |

Runs: `mix2-haiku-2026-12-30`, `mix2-sonnet-lead-2026-12-30`. Scorecard: `python evals/one_company.py CDSL` (or `GROWW`).

**Experiments 1 and 2 together**

| Three companies, 54 answers | All Haiku | Sonnet in four roles |
|---|---|---|
| **Right** | 34 (63%) | **43 (80%)** |
| Flawed | 14 | 8 |
| Wrong | 1 | 1 |
| Blank | 5 | 2 |
| Average cost | $0.17 | $0.64 |

Question by question, only the Sonnet setup was right on 11, and only all Haiku on 2 (chance of a gap this size by luck: about 2%, if questions are independent, which they are not quite).

**What it shows.** The Sonnet setup scored higher on all three companies, by 2, 6 and 1. Neither setup answered "has management done what it said" for CDSL or Groww, or gave a full governance answer: reading is still the limit.

**Limits.** One run each, one grader. Setups were hidden and shuffled, and graded before costs were seen. The two setups did their research separately, so part of each gap is luck in what was found. Only the 18 answers and the points against were graded, not the writing.

**Decision.** Recommended: switch. Waiting for the user.

## Experiment 1: Sonnet in the deciding roles (30 Dec 2026)

**Question.** Does Sonnet 5.6 as orchestrator, challenger, checker and writer give better reports, with Haiku still reading?

**Held the same.** IIFL Finance, code at commit `59407af`, 18 questions, FY26 annual report and shareholding pattern (no call transcript or presentation), industry research, reader and five analysts on Haiku 5.5 (high). Web searches were live, so pages found could differ.

| | A: all Haiku | B: Sonnet in four roles | C: B's research, Haiku for the last steps |
|---|---|---|---|
| Orchestrator | Haiku | **Sonnet** | **Sonnet** (B's) |
| Reader and analysts | Haiku | Haiku | Haiku (B's) |
| Challenger, checker, writer | Haiku | **Sonnet** | Haiku |
| **Right** | **13** | **15** | **12** |
| Flawed | 3 | 2 | 5 |
| Wrong | 0 | 1 | 1 |
| Blank | 2 | 0 | 0 |
| Points against the company, right | 2 of 2 | 4 of 4 | 4 of 4 |
| Answers shortened by the checker | 16 | 4 | 20 |
| Tokens in / out | 1,918,226 / 84,420 | 1,545,248 / 72,152 | 1,615,379 / 68,994 |
| **Cost** | **$0.19** | **$0.72** | $0.19 |

Run names: A `mix-haiku-2026-12-30`, B `mix-sonnet-lead-2026-12-30`, C `mix-sonnet-orch-2026-12-30`.

Sonnet's share of B: checker $0.40, challenger $0.10, writer $0.06, orchestrator $0.03. Haiku: $0.13.

**What it shows**

- B against C is the cleanest comparison, because both start from the same research: 15 against 12. Haiku's checker cut out parts that answered the question (whether an expansion is funded, that rates had risen, whether rivals could copy the business). Sonnet's kept them.
- A against B (13 to 15) is within normal luck: all-Haiku runs on IIFL have scored 8 to 16.
- The wrong answer in B came from the research, and Sonnet's checker passed it: "no targets for FY27", though a page the team had collected gives about 25% loan growth. No setup got this question right. Better checking does not repair missed reading.
- A listed the tax notice as a red flag; B and C did not, though both have it as their most serious point against the company.

**Limits.** One company, one run each. Setup names were hidden and shuffled while grading, but the grader had already seen the costs and lists of gaps. The writing itself was not graded. B's last step was run again after the computer ran low on memory; about $0.03 of repeated work is not in its cost.

**Bug found.** A run stopped in the middle of a company and then resumed can fail in a later step: the writer was handed a saved answer of the document reader (`'Found' object has no attribute 'headline'`). Not fixed yet.

**Next.** Repeated on two more companies: Experiment 2.

## Earlier results: whole reports

IIFL Finance, 18 questions (`python evals/one_company.py IIFL`). The code changed between these runs, so they are not repeats of one setup.

| Date | Run | Model | Right | Flawed | Wrong | Blank | Cost |
|---|---|---|---|---|---|---|---|
| 22 Dec | IIFL-haiku-test | Haiku | 12 | 4 | 0 | 2 | $0.06 |
| 22 Dec | IIFL-haiku-test-2 | Haiku | 11 | 4 | 0 | 3 | $0.10 |
| 23 Dec | IIFL-haiku-test-3 | Haiku | 10 | 4 | 0 | 4 | $0.10 |
| 23 Dec | IIFL-haiku-test-4 | Haiku | 16 | 1 | 0 | 1 | $0.10 |
| 23 Dec | b8f10558 | Haiku | 15 | 3 | 0 | 0 | $0.10 |
| 23 Dec | eval-10 | Haiku | 8 | 7 | 0 | 3 | $0.11 |
| 23 Dec | IIFL-sonnet | Sonnet everywhere | **17** | 1 | 0 | 0 | $2.09 |
| 24 Dec | IIFL-haiku | Haiku | 15 | 2 | 0 | 1 | $0.10 |
| 24 Dec | IIFL-haiku-high | Haiku, thinking high | 14 | 3 | 0 | 1 | $0.12 |

Five companies at a time, all Haiku (`python evals/report.py RUN`):

| Date | Run | Right, of all | Right, of those answered | Wrong, of those answered |
|---|---|---|---|---|
| 23 Dec | eval-10 | 55 of 95 (58%) | 76% | 8% |
| 23 Dec | eval-5 | 55 of 95 (58%) | 68% | 4% |
| 23 Dec | eval-5b (web search was failing) | 43 of 90 (48%) | 72% | 5% |

## Earlier results: the document reader alone

A hundred questions with known answers, Haiku (`python evals/hundred.py NAME [held]`). Experiment 1 did not change the reader.

| Recorded as | Tuning set (70) | Held-back set (30) | Together |
|---|---|---|---|
| base-1 | 64 | 23 | 87 |
| dates-1 | 63 | 23 | 86 |
| fixes-1 | 64 | 25 | 89 |
| months-1 | **69** | **26** | **95** |

These are today's marks. When first graded, fixes-1 was 88; an answer key was corrected afterwards.

## Earlier results: Ask the documents (chat)

Haiku, 29 Dec: 25 of 28, then 26 of 28, then 36 of 39 with harder questions added. On 32 questions drawn at random from 173: 26 right, 5 partly right, 1 wrong (81%).

## Adding an experiment

Change one thing. Run the old and new setup on the same day, code, company and documents. Copy this:

```
## Experiment N: what changed (date)
Question. Held the same. Table of setups with right / flawed / wrong / blank / cost. What it shows. Limits. Decision.
```

Roles are set in `.env`: `PICKS_MODEL` (analysts), `PICKS_READER_MODEL` (reader), `PICKS_LEAD_MODEL` (orchestrator, challenger, checker, writer, price note).
Saved research under 7 days old is reused when documents and instructions are unchanged, so a new model does not show until then.

## 30 December 2026: the search on 260 new questions, and two fixes for answers left out (no AI)

**Search.** New set `pages.json` (see `README.md`): 260 questions on 21 companies, right page known, question alone given to the search.

| Right line reaches the reader | Before | After |
|---|---|---|
| Tuning companies (113) | 80% | 94% |
| Held-back companies (92) | 79% | 85% |
| Fresh companies (55) | 87% | 89% |
| All (260) | 81% | 90%: 22 gained, none lost |
| Older 134 questions | 87% | 87% |
| `hundred.py search`, tuning and held | 64 of 66, 26 of 28 | 64 of 66, 27 of 28 |

What changed in `knowledge.py` and `wording.py`:
- "Q2FY27", "Q2 FY'27", "Q2-2027" and "the September 2026 quarter" are now one quarter. Slides printed the first as one word, so nothing found them.
- The best row of a table counts beside the whole passage (weight 0.2). At 0.5 and 1.0 older questions were lost: 115 and 109 of 134, against 117.
- The glossary has the headings that Schedule III and the BRSR prescribe.

What did not work:
- A first glossary made from the misses: tuning 77% to 91%, held back only 76% to 78%, fresh 87% to 87%. It had learned the questions. The
  systematic one replaced that approach. (These figures are from before the answer key was corrected.)
- Leaving out filler words ("much", "own", "company"): one older question lost, nothing gained beside the rest.

**Answers that left out what a page had** (72 of 85 comparable failures). `musts.py`: governance must say what is known of promoters' pledges and
related-party dealings, cash_backed both cash and profit, news_flow the latest quarter. The analyst is told once, with the line; what governance still
leaves out is quoted at the end. Replayed on saved reports: the governance answers of CDSL and Groww get their missing lines in both model mixes.

**"nil (0)" thrown out.** The proof asked for a printed 0, so a right "no shares pledged" was refused. A quoted line that says there is none now proves 0.

Not measured: a live run with these changes. That needs AI credit. management_delivery is still weak: it needs last year's call.


## The second look: a cut sentence is looked for on the other pages (30 Dec 2026, free)

`picks_agent/further.py`, replayed with `evals/further.py` on 24 saved reports of 18 companies. The checker had cut 121 pieces that say something; code found a page that may prove 11 of them, 14 pages for the checker to read. Read by hand (Claude): 9 are true and worth having back, such as the rise of the repo rate to 6.00% (3 reports) and Groww's statement on related parties; 2 are vague ("growth is well above 25% a year") and are left to the checker. The rest of the 121 are judgements or have no page with their words and figures.

The filters were set while reading these same reports, so expect a little worse on new ones. What the checker then says, and whether more answers become right, needs a live run: not made yet.


## The gap check: what a full answer holds and this one leaves out (30 Dec 2026, free)

`picks_agent/gaps.py`, replayed with `evals/gaps.py` on the same 24 saved reports (432 answers). It fills 18: the quarter just reported in answers on news (10), today's repo rate on India (4), a target the answer denied (2), the fall of the gold price (1, its mark from 1 to 0) and profit beside cash (1). All five facts that the Haiku and Sonnet mix had on a page and never put in an answer (IIFL guidance and world, Groww cash, news and India) are now there.

Read by hand (Claude): 16 are right and wanted. One target may be a joint venture's and not the company's (QPOWER, 50% growth for FY28). One repeats a slip of the answer it is taken from (CDSL, "June quarter (July-September)"). A first version repeated a target the answer already gave; mended.

It was built from these five cases and mended on these reports, so expect less on new ones. A filled line quotes a page: it states the fact but does not weigh it. Whether a grader now calls the answers right was not measured.
