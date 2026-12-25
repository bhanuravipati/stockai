# Ready to Buy: open problems, research and decisions

Working file. Each problem has what we saw, what research says, what we chose, and how we know it works.
Evidence is from three paid Haiku runs on IIFL Finance: `agents/picks/runs/IIFL-haiku-test`, `-2`, `-3`.

Limits on any solution: Haiku only; about 1 million input tokens for each company; code scores, never the AI;
any company and sector; no paid run without the user's yes.

## Problems

### P1. A serious open risk does not lower the score
Run 3 leads its objections with a Rs 9,292 crore tax notice, yet `clean_record` is 0 and company news rose from 63 to 75.
An objection of severity 3 only holds back a Top pick.

### P2. One analyst finds a fact and the one who needs it never uses it
The notice was on a page opened in the team step (s590) and in a search result (s607). The news analyst was sent back for it and
wrote "was not checked" as a gap. Only the challenger, with a fresh search allowance, settled it.

### P3. The same questions are answered in one run and blank in the next
Same company, same report, a day apart. Runs 1 / 2 / 3:

| Question | 1 | 2 | 3 |
|---|---|---|---|
| management_delivery | 1 | 0 | blank |
| vision | 0 | 0 | blank |
| governance | -1 | blank | 1 |
| world | -1 | blank | blank |
| industry_future | 0 | blank | blank |

Run 1 had no annual report, so 2 against 3 is the fair comparison.

### P4. A date can be wrong though every figure is on the page
"The shares fell 12.3% on 22 December (the Monday close)". The page is dated Tuesday 22 December and says "on Monday", which is the 21st.

### P5. Points are chosen by the AI with no fixed meaning
`cash_backed` moved from 0 to 1 on the same figures, and `clean_record` from -1 to 0 on much the same fines.

## Research

Papers were found with the Lacuna research tools and read as Lacuna's summaries, not in full. The LangChain docs MCP server connected but
its tools would not load, so its pages were read through search extracts, and class names checked with the LangChain API reference tools.

| Problem | Source | What it found | What it means here |
|---|---|---|---|
| P2 | [Collective reasoning under distributed information (HiddenBench)](https://lacuna.tiptreesystems.com/work/assessing-collective-reasoning-in-multi-agent-llms/version/art_37f8c3fafce142b59403958d4871541d) | One agent with all facts was right 80.7% of the time; a group with the facts split between them 30.1%. More agents made it worse. Sharing facts before deciding helped a lot. | Our exact failure. Pool the pages, then decide. Do not add analysts. |
| P2 | [Deep Agents context engineering](https://docs.langchain.com/oss/python/deepagents/context-engineering), [subagents](https://docs.langchain.com/oss/python/langchain/multi-agent/subagents) | Subagents are isolated by default. What they share goes through files or state. | Our shared state is the source registry: every page any analyst opened is already in it. |
| P3 | [Stochasticity in deep research agents](https://lacuna.tiptreesystems.com/work/evaluating-stochasticity-in-deep-research-agents/version/art_f8f1a392746845b988e6e6a6814e2c6f) | Runs differ mostly through reasoning and the first steps, less through which pages are opened. Structured output and agreed queries cut the variation by 22%. | Fix the search words in code; ask for a structured answer. |
| P1, P5 | [LEAP](https://lacuna.tiptreesystems.com/work/leap-likelihood-elicitation-and-aggregation-for-llm-based) | The model judges one piece of evidence at a time and plain maths combines them, with no model in that step. | Keep points in code, and let a grave matter move them there. |
| P5 | GAMUT (arXiv 2607.19322, search extract only) | Structured criteria work better written as flat checklists. | Say what each mark means for each question. |
| P4 | [TrustTrade](https://lacuna.tiptreesystems.com/work/trusttrade-human-inspired-selective-consensus-reduces), [civil-time benchmark](https://arxiv.org/pdf/2611.29972), [SPAN](https://arxiv.org/html/2511.09993v2) | Time facts should come from code. No study of "on Monday" against a page's date was found. | Check weekdays with a calendar in code. |
| all | [CryptoAnalystBench](https://lacuna.tiptreesystems.com/work/cryptoanalystbench-failures-in-multi-tool-long-form-llm/version/art_bc812c4a80c0410b975cf1718afdd33c) | Extra instructions helped strong models and made weaker ones worse. | We use Haiku: prefer code and small separate calls to longer prompts. |

## Decisions

| Problem | What was built | Where |
|---|---|---|
| P1 | An open severity 3 objection about conduct (`clean_record`) puts that answer at -2 and takes 10 points off the total, once. Code links objections about notices, fraud and the like to `clean_record`, and sets how grave they are when a sum is given: under Rs 10 crore never 3, from Rs 1,000 crore always 3. | `lib/picks/score.ts`, `picks_agent/challenge.py` |
| P2, P3 | A closing step after the five analysts. Each blank question gets one Haiku call with up to 14 passages from everything anyone read, found with fixed words. `clean_record` is asked again when a serious matter is unsaid. An answer counts only if its quotes and figures are on the pages. | `picks_agent/closing.py` |
| P4 | A full date with a weekday it does not fall on is moved back to that weekday, if a cited page names the weekday. Analysts are also given the last week's days and dates. | `guards.wrong_days`, `team._calendar` |
| P5 | What each mark means, for all 18 questions the closing step covers, given to the analysts and to the closing step. | `closing.MARKS` |

Considered and not built:
- Running the team several times and taking the majority: several times the cost.
- Reusing an earlier run's answers for blanks: it would hide that this run did not find them, and can go stale.
- More analysts or a longer debate: HiddenBench found it makes things worse.
- Lowering the score for every severity 3 objection: the saved Premier report has one about a share price low, already counted in technicals.

## How we know

Free checks only; no AI credit was spent.
- Tests written for each rule: `tests/test_closing.py`, `tests/test_guards.py`, `lib/picks/score.test.ts`.
- On the third IIFL run's saved pages, the fixed words bring the Rs 9,292 crore notice and the court's stay to `clean_record`, and Project PACE to `vision`. The step's whole text for five questions is about 160,000 characters, roughly 40,000 tokens.
- With the P1 rule that run goes from 57 "Wait" to **46 "Skip"** (price and accounts figures from the second run).
- The replay over saved runs showed the company's market value (Rs 19,600 crore) counted as a claim. Fixed in `guards.claims`.

## Result of the fourth run

Fourth full Haiku run on IIFL Finance (`agents/picks/runs/IIFL-haiku-test-4`, 2026-12-23): 971,200 input and 47,212 output tokens, 17 of 19 answered (runs 2 and 3: 15 and 14), score 47 "Skip" (price and accounts figures from the second run; 58 without the rule and the flag).
- P1, P2: the notice is in `news_flow` (-1), `clean_record` (-1), the first objection (severity 3, placed on `clean_record`) and a red flag. The analysts found it themselves this time.
- P3: all five questions of the P3 table are answered. The closing step had only one blank to settle (`demand`), so it is barely tested and one run does not prove it steadier. `policy` was answered, then removed whole by the reviewer because one judgement in it was not shown.
- P4: the fall is dated 21 December, correctly.
- P5: marks still move: `india` went from -1 in three runs to 1, `demand` from 1 to 2.
- New: the notice was flagged `fraud_action`, so the page would say "regulatory action for fraud or manipulation" about a disputed tax notice. That overstates it, and the flag alone forces "Skip", whatever the 10 points do.
- New: `news_flow` and `clean_record` say the case is before the court but not that the court has stayed it. Only the objection does. (Corrected: at least six pages say it, among them s590, which `news_flow` cites.)

## Before that run

Not known until a paid run: whether Haiku answers the blanks correctly from these passages, and whether marks are steadier from run to run.
For `management_delivery`, `world` and `industry_future` the pages found were not judged one by one.

Rules of thumb to revisit: the 10 points, and the Rs 10 and Rs 1,000 crore limits, which take no account of the company's size.

# Second round: three problems from the fourth run

## Problems
- **P6. An allegation is shown as a finding.** Flag type `fraud_action` covers both, reads "regulatory action for fraud or manipulation", and forces "Skip" alone.
- **P7. The latest status is missing.** The court's stay is on at least six pages of the run, but not in `news_flow`, `clean_record` or the flag.
- **P8. The reviewer throws away proven facts.** `policy` lost everything for one judgement. The reviewer's instructions already say to keep the figures; Haiku did not follow them.

## Research
Papers read as Lacuna's summaries. LangChain docs again only through search extracts, because that server's tools would not load.

| Problem | Source | What it says | What it means here |
|---|---|---|---|
| P6 | [Wolfsberg Group FAQs](https://wolfsberg-group.org/resources/20/118), [LexisNexis](https://www.lexisnexis.com/blogs/gb/b/compliance-risk-due-diligence/posts/weighing-an-adverse-press-result) (search extracts) | Compliance teams rank by stage: allegation, investigation, charge, finding. | Give the flag a stage; only a finding or an action in force forces "Skip". |
| P7 | [Steward guide](https://steward.beehiiv.com/p/what-is-adverse-media-screening-a-practical-guide-for-aml-teams) (extract) | An allegation shown without its outcome stays open for ever. | Look for the outcome of the same matter. |
| P7 | [From Facts to Conclusions](https://lacuna.tiptreesystems.com/work/from-facts-to-conclusions-integrating-deductive-reasoning/version/art_3bb9a1c9570b463089455893db33dff4) | Judge each document first, then combine; prefer the newer when one is outdated. It needed a trained model. | Do the small part we need in code: same sum, same matter. |
| P8 | [FinGround](https://lacuna.tiptreesystems.com/work/finground-detecting-and-grounding-financial-hallucinations/version/art_c3c01c25e7dc4b3baa1760a22e58a87c) | Checks financial answers claim by claim and changes only the unsupported ones: 68% fewer made-up facts than the best alternative. | Split a refused answer and check the parts. |
| P8 | [RelGraph-Judge](https://lacuna.tiptreesystems.com/work/relgraph-judge-verifying-inter-claim-relations-for-long) | Parts that are each true can be joined by a false "because". | Split only at sentence ends and semicolons, never inside a sentence. |
| P8 | [LangSmith RAG evaluation](https://docs.langchain.com/langsmith/evaluate-rag-tutorial) (extract) | Its judge gives one yes or no for a whole answer. | Too coarse for us, so run it for each part. |

## Plan
1. **Stage (P6).** `guards.stage_of(text)`: `alleged` when the text speaks of a notice, claim or probe and nothing decided or in force; otherwise `found`, so a doubt keeps today's strict rule. Only for `fraud_action`. Saved on the flag as `stage` (optional: old reports work as before).
   In `score.ts` an alleged flag no longer forces "Skip". It counts like a grave open matter: `clean_record` at -2, 10 points off once, never a Top pick. Page and story say "Open allegation, not proven".
2. **Latest status (P7).** `guards.with_status(text, ids, registry)`: when a text gives a large disputed sum, look on every page that names the company for a sentence with **the same sum** that says a court paused or cancelled it. Add one fixed sentence and the page. Nothing is added when pages also say the relief ended, or when the sentence is only a hope ("seeks a stay"). Run in the check step, over answers, objections and flags, when all pages are in. No AI.
3. **Keep the proven part (P8).** In the check step an answer refused whole is split at sentence ends and semicolons, and the parts are checked in one more call. Kept only if its **first** part (the main fact) is proven. A mark of 2 or -2 becomes 1 or -1. Not for objections, flags or `crowd_mood`.
4. **Prove it free.** Tests first; replay 1 and 2 over every saved run; then all suites.

Not doing: moving marks because of a stay (it is not a ruling), stronger reviewer wording (already there and ignored), a dearer reviewer model (Haiku only).

## What was built and how it was checked (free, no AI)
- `guards.stage_of`, `guards.with_status`, `guards.parts`; `Research.check` and `_proven_parts` in `steps.py`; `isAlleged` in `score.ts`; page and story wording. Tests: `test_check.py`, `test_guards.py`, `score.test.ts`.
- Added while building: a claim a court or tribunal has cancelled is no longer the gravest kind, and an open allegation about it is dropped.
- Replay over the saved runs: the fourth run's flag reads as an open allegation. The court's pause is added to 7 texts, all about IIFL's notice and all right on their page; no text of Emmvee, Premier or Infosys changes.
- IIFL's fourth run stays 47 "Skip", now because "The overall score is below 50" and not for a fraud label.
- Limits: a matter without a sum gets no status; stage is read from words, and unclear wording keeps the strict rule; whether Haiku passes the right parts of a split answer is only known from a paid run.

## Three-company run (`b8f10558-ecd2-442b-aac1-4b7f13bdd986`, 2026-12-23, Haiku)

| Company | Score | Answered | Tokens in / out |
|---|---|---|---|
| IIFL | 46 Skip | 18 of 19 | 1,059,102 / 50,646 |
| CGCL | 67 Top pick | 17 of 19 | 868,884 / 44,319 |
| HEXT | 57 Wait, evidence partial | 14 of 19 | 690,885 / 38,180 |

About 5 minutes for all three, about $0.33 at list price before cache discount. It was resumed after a stop and a server restart. No annual report was found for HEXT.

Worked: the court's pause was added to IIFL's answers and first objection. The reviewer removed IIFL's fraud flag, as only alleged, so the stage label was not tried. Splitting a refused answer was tried on HEXT's two and saved neither. The closing step settled 2 of 5 blanks.

Open problems found by reading the pages:
- **P9. A bad fact on a cited page is left out.** `latest_results` for CGCL (+2) cites s546, which also says bad loans rose 22 basis points to 1.2% on gold loan slippages and cover for them fell to 33.3% from 43.2%. Neither is anywhere in the report of our only Top pick.
- **P10. The company's own growth is marked as industry demand.** CGCL `demand` is +2 for its own 60% loan growth, while saying the sector grew moderately. IIFL's is +1 the same way.
- **P11. Chart rows are read under the wrong name.** CGCL `order_book`: 56,019 to 70,155 is MSME, not all loans; housing went from 59,723 (not 49,690) to 83,253. Every figure is on the page, so the number check passes (s518).
- **P12. Marks for a lender's cash still differ.** IIFL -2, CGCL 0 in the same situation; the fixed marks say 0.
- **P13. Smaller slips.** IIFL objection 4 says loan limits went "down from 75%" to 85%; they went up. HEXT `management_delivery` gives 1.7% beside a yearly figure without saying it is against the previous quarter (the yearly one is 4.5%).

Effect: with CGCL's `demand` at 0 and `latest_results` and `clean_record` at 1 it is still 66, one point above the Top pick line. IIFL with cash at 0 is 47.

# Third round: P9 to P13

## Research
Papers read as Lacuna's summaries; LangChain docs through search extracts only.

| Problem | Source | What it says | What it means here |
|---|---|---|---|
| P9 | [GAMUT](https://lacuna.tiptreesystems.com/work/two-level-meta-rubrics-for-evaluating-open-ended) | Leaving facts out was the main error of all 14 models tested; yes/no checks are what a judge does reliably. | Check for what is missing, not only for what is wrong. |
| P9 | [OmitEHR](https://lacuna.tiptreesystems.com/work/omitehr-scalable-omission-detection-in-llm-generated), [COVERAGE-TRACE](https://lacuna.tiptreesystems.com/work/coverage-trace-source-side-counterfactual-tracing) | Omissions are found from the source side: which facts there matter, and are they in the summary. | Go from the cited page to the answer. They need a trained model or model scores; we use the page's own "Negative Points" list and worsening words. |
| P9 | [Deep Agents rubrics](https://docs.langchain.com/oss/python/deepagents/rubric) (extract) | A second model grades the work and sends it back; beta. | Same loop, but our checks are code: free, and the same every time. Not adopted. |
| P11 | [Drilling reports](https://lacuna.tiptreesystems.com/work/from-pdf-drilling-reports-to-a-trusted-database) | Code read charts 98.5% right, a small vision model 47.2%; a value code cannot place is flagged, not guessed. | Our text has lost the chart's layout, so say so and refuse the value. |
| P10, P12 | [Evaluators disagree](https://lacuna.tiptreesystems.com/work/when-evaluators-of-ai-agents-disagree-an-empirical) | Model judges are steady but often wrong in the lenient direction; simple fixed checks caught more. | Where our marks have a hard condition, code enforces it. |

## Plan
1. **P9** `guards.left_out`: lines on a web page an answer with a good mark cites, that name a worsening or stand under "Negative Points", hold figures, and are nowhere in the answers. The analyst is told once. What is still unsaid is quoted in the answer by code, and a 2 becomes a 1.
2. **P11** `mixed_charts` in `periods.py`: values above a line of dates that is followed by a list of names, with at least two values per date. The parser marks them; `guards.nameless` refuses such a figure unless a cited page also gives it elsewhere.
3. **P10** `guards.fair_mark`: `demand` and `industry_future` get 2 only with an industry figure above 15%, and `demand` gets no good mark without a word on the industry.
4. **P12** `guards.fair_mark`: a lender's `cash_backed` is not below 0 when the cash went out as loans, unless cash was already negative before loans. An objection resting on that alone gets severity 1.
5. **P13** `guards.wrong_way` ("down from 75%" after 75% or 85%) and `guards.wrong_basis` (a figure its page calls "sequentially", given as yearly).
6. All run where answers are saved, settled, closed and last in the check step. Then replay over saved runs, then all suites. No AI.

## What was built and how it was checked (free, no AI)
- `guards.py`: `left_out`, `complete`, `nameless`, `fair_mark`, `only_lending`, `wrong_way`, `wrong_basis`, `finish`. `periods.py`: `mixed_charts`. Used in `team.py` (save and end), `closing.py` (through `settle`), `challenge.py` and last in `steps.py`. Saved page texts are read afresh (`-3.json`) so charts get their mark.
- Narrowed after the replay: only a worsening or reliance on one customer is raised, not every line under "Negative Points" (stock levels, creditor days).
- Replay over the saved runs. CGCL: bad loans and cover quoted, `latest_results` 2 to 1, `demand` 2 to 1, the wrong chart sentences go. IIFL: `cash_backed` -2 to 0, the cash objection becomes small, the wrong "down from 75%" goes. HEXT: the 1.7% is explained.
- Effect on the marks: CGCL 67 to 66, still Top pick by one point; IIFL 46 to 47, still Skip. Saved reports are not rewritten.
- Limits: bad news is seen only on a cited web page, in known words, with a figure. A page nobody cites, or the company's own report, is not covered. Industry growth is read from words. How Haiku reacts to the new notes is known only from a paid run.
- Research younger than 7 days is reused, so CGCL, HEXT and IIFL keep their old reports until then unless run anew.

## Capri run after the third round (`runs/CGCL-haiku-test`, 2026-12-23, Haiku, paid once)
1,077,034 tokens in, 48,796 out, about $0.13 at list price, 7.5 minutes (the connection dropped several times; the search result pages may be thinner for it). 17 of 19 answered.

Worked: `latest_results` is 1 and states the bad loans, their cover and management's view; `demand` rests on the industry's forecast (16% and 25-30%); lender's cash is 0; no chart value without a name.

New problems, found by reading the pages:
- **P14. Another company's trouble is pinned on this one (grave).** Objection 1 on Capri is IIFL's Rs 9,292 crore tax penalty (s578). `guards.open_matters` asks only that the line names the company, not the sentence. On `clean_record` with severity 3 it takes 10 points and bars a Top pick. In the saved runs this is the only wrong case.
- **P15. A split makes a share look 72% down.** Yahoo's prices for CGCL drop from 769.65 to 193.73 on 1 January 2024 (BSE: 1 March 2024) because of the 1:1 bonus and 2:1 split; earlier prices are not adjusted and Yahoo lists only the split. Real 3-year return is about +11%, not -72.3%. It reaches the figures, the technicals and the story, and any page using this history.
- **P16. Smaller.** The Q1 FY27 presentation was used though a Q2 one exists. `guidance` stayed blank though s517 and s574 give the FY27 target: the closing answer used figures from a page it did not quote. `policy` counts the repo rate again, which belongs to `india`.

# Fourth round: P14 to P16

## Research
| Problem | Source | What it says | What it means here |
|---|---|---|---|
| P15 | [yfinance price repair](https://ranaroussi.github.io/yfinance/advanced/price_repair.html) (extract) | A known Yahoo fault: the split is recorded and earlier prices are not adjusted. The repair applies the split by hand. | Same repair in our code. |
| P15 | Own measurement, 395 largest companies, daily prices since December 2020 | 7 show a one-day gap this large. Trent, Motilal Oswal and Capri have a split later in the **same calendar year**, and the gap falls on 1 January (Capri on BSE: 1 March). Vedanta, Tata Motors PV and PB Fintech have no split. Diamond Power's gap is in another year than its split. | Repair only a gap that a recorded split in that year explains. Never a demerger or a crash. |
| P14 | Lacuna search, nothing on point | - | Go by the clause, not the paragraph. |

## Plan
1. **P15** `lib/price-splits.ts`: `splitGaps(daily, splits)` finds a gap in the year of a recorded split, on or before it, of the split's own size or a whole multiple of it (a bonus given the same day that Yahoo forgot), within 6%. `applyGaps` divides earlier prices and multiplies earlier volumes. Used by `getPriceHistory`, `getPriceHistoryRange`, `getMarketSeries`. Weekly and monthly charts look the gap up in daily prices.
2. **P14** `guards.own_part`: the clauses of a sentence that name the company, or that follow with "it" or "the company". `open_matters` and `left_out` read only those.
3. **P16** Documents: one found before competes with one found now, and the newest wins. Closing: a figure standing on another page it was shown adds that page as a source; the reviewer still reads it. Marks: a change of the repo rate belongs to `india`, not `policy`.
4. Tests first, replay, live check of Yahoo prices, all suites. No AI.

## What was built and how it was checked (free, no AI)
- P15: `lib/price-splits.ts`, used by the three price functions of `lib/yfinance.ts`, so also by charts and the portfolio check. Live: Capri +11.7% over 3 years (was -72.3%), `nifty_3y` -2 to -1; Motilal Oswal and Trent repaired; Vedanta and Infosys untouched.
- P14: `guards.own_part`. Over the saved runs the wrong case is gone and IIFL's own matters stay. Found in the same replay and fixed: Blackstone's Rs 5,000 crore **investment** in IIFL counted as the size of a trouble (`_RAISED`, `_FUNDS`).
- P16: newest document wins, also over one found now; the closing step may add a page it was shown when a figure stands there; the repo rate is marked under `india` only (an instruction, not a code check).
- Limits: a demerger still looks like a fall. A forgotten bonus with no recorded split stays unrepaired. If a sentence names two companies in one clause, code cannot tell whose trouble it is. Not yet tried in a paid run.

# Fifth round: true facts used wrongly

## The big picture
Hand grading of the Capri run (19 questions): 13 right, 4 flawed, 2 blank; one of 4 objections wrong. **No flawed answer was made up.** Sorting P1 to P16 and these four gives four causes:

| Cause | Problems |
|---|---|
| True text, wrong use: whose, what or when | P4, P10, P11, P13, P14, old loan book |
| Known to the team, missing from the answer | P2, P3, P7, P9, the "no target" claim, blank guidance |
| What a mark means, or one fact counted twice | P1, P5, P6, P8, P12, repo rate in `policy` |
| Wrong input data | P15 |

**Root cause:** the reviewer asks "do the cited pages support this?". A true old figure passes. A target on a page the answer does not cite is never shown to it. It removed nothing in that run.

## Research
| Source | Standing | What it says | What it means here |
|---|---|---|---|
| [RAGChecker](https://lacuna.tiptreesystems.com/work/ragchecker-a-fine-grained-framework-for-diagnosing-retrieval) (excerpts) | NeurIPS 2024 | Over 8 systems and 10 datasets, 26 to 37% of claims were wrong yet came from a relevant page; 3 to 10% were made up. Asking for more use of the context also raised errors from noise. | Same picture as ours. More prompting is not the cure. |
| [FActScore](https://lacuna.tiptreesystems.com/work/factscore-fine-grained-atomic-evaluation-of-factual) (excerpts) | EMNLP 2023 | Measures whether facts are supported, not what is missing; its authors list that as a limit. | A support score, Ragas faithfulness included, cannot see the second cause. |
| [Sufficient Context](https://lacuna.tiptreesystems.com/work/sufficient-context-a-new-lens-on-retrieval-augmented) (excerpts) | ICLR 2025 | Whether the pages hold an answer is a separate question from whether they support a given one. | Check "there is none" against all pages read. Their judge is a large model; ours is code. |
| [LLMs cannot self-correct](https://lacuna.tiptreesystems.com/work/large-language-models-cannot-self-correct-reasoning-yet) (summary) | ICLR 2024 | Asked to think again with no new information, models got worse. | Send the analyst the exact line and page, never "check again". |
| [FinVerify](https://lacuna.tiptreesystems.com/work/finverify-a-verification-framework-for-financial-agents) (excerpts) | arXiv, Nov 2026, not peer reviewed | Fixed rules for period, source and unit. The authors say the effect of each rule is not known. | Supports rules in code; proves none of ours. |
| [FinGround](https://lacuna.tiptreesystems.com/work/finground-detecting-and-grounding-financial-hallucinations/version/art_c3c01c25e7dc4b3baa1760a22e58a87c) (excerpts) | ACL 2026 | Checks time claims and number claims each in their own way. | Same. |

Venues of the first three were confirmed on Lacuna, which counts 154 citations for RAGChecker and 2,235 for FActScore. No study of false "not found" claims with a ready method was found; that check is our own design.

## Decisions
- **Built:** `picks_agent/overlooked.py`. `later_figure` (the whole loan or order book, `order_book` only) and `unseen_target` (`vision`), both searching every page read. The analyst is sent the line first; if it stays, code quotes it beside the answer. Blank `guidance` takes the company's nearest target at 0, which is what the marks give for targets without a record. No mark of an existing answer changes.
- **Dropped: the label check.** On 226 labelled figures it doubted 24. 23 were right (the label stands in the page's heading) and one is the chart mistake `nameless` already finds. It missed the case it was meant for: Capri's page prints "Retail credit:" just before the 15-17%, so that answer follows the page's own heading, and counting it as a mistake was doubtful.

## How we know
13 saved reports replayed: 3 changes, all in the Capri run and all right. The first version had 3 bad results (Emmvee's 6 GW expansion taken for its order book, a year-end target taken for a figure reached, "1921%" from a lost dash); each is now a test.

Limits: tuned on the same reports it was tested on. Other measures than the loan or order book are not compared. Targets are found by their wording. Not tried in a paid run.
