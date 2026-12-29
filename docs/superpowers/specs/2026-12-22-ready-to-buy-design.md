# Ready to Buy: from the whole market to a short list you can trust

Status: draft for the user's approval, 22 December 2026. Nothing here is built yet.

**Contents:** 1 How to use this document · 2 Why · 3 Goals and limits · 4 Decisions · 5 The journey · 6 Architecture · 7 Stages 1–4 (no AI) · 8 Technicals · 9 The research team · 10 Harness and context rules · 11 Scoring and verdict · 12 Data formats · 13 Storage and API · 14 Failures, cost, safety · 15 Pages · 16 Testing · 17 Build phases · 18 Approaches · 19 Open points

---

## 1. How to use this document

For the person or AI model building this, one phase per session:

1. Read sections 2 to 6, then your phase in section 17 and the sections it names.
2. Read `CLAUDE.md` and `AGENTS.md`. This Next.js version differs from older ones: read the guide in `node_modules/next/dist/docs/` before writing a page or route.
3. Open every existing file your phase says to reuse. **Reuse beats rewriting.** The line "Reuse" is an instruction, not a suggestion.
4. Write a plan for that phase only, then build it test-first.
5. A phase is finished only when every "Done when" line is true and you have seen it yourself.

Rules that never bend:

- **Code calculates and scores. AI reads, judges and writes.** An AI never produces a score total, a verdict, a ranking or a growth rate.
- **No source, no claim.** A finding without a page behind it is dropped.
- **Missing is not zero.** Missing data is shown as missing and left out of the average.
- **Never name a company, symbol or sector in code, prompts or skills.** Only in tests.
- **No test calls a paid model or the network.** Ask the user before any paid run.
- If this document and the code disagree, trust the code, and tell the user.

Words used here:

| Word | Meaning |
|---|---|
| Harness | Everything around the model: tools, limits, files, permissions, checks. It makes a weak model reliable. |
| Deep Agent | An agent from the `deepagents` library: it plans, uses files and delegates to subagents. |
| Subagent | A specialist with its own empty context. It returns a short summary, not its working notes. |
| Graph | A LangGraph program: named steps (nodes) joined by arrows (edges), with saved state. |
| Checkpoint | State saved after each step, so a crashed run continues instead of starting again. |
| Brief | A short, checked set of facts about the economy or one industry, shared by many companies. |
| Finding | One answered question: a score from -2 to +2, a reason, and its sources. |

## 2. Why

Investors don't know which stocks to pick, or whether to trust a pick. This feature takes them from the whole market to a few companies in steps they can follow. Each survivor has been studied, argued against and checked. They leave confident about picking a company **or** leaving it.

## 3. Goals and limits

**Goals**

- One guided path: screen → industries → compare → top 3 → research → winners.
- Every elimination has a visible reason.
- One confidence score out of 100 that opens up into its parts.
- Technicals an investor can read: trend on three time frames, moving averages, RSI, support, resistance.
- Research a second person can check: every claim links to its page.

**Not included:** placing orders, price targets, position sizes, alerts, accounts, intraday trading.

**It has failed if:**

- it always finds winners, even in a bad market;
- a company wins because it was the only one left in its industry;
- the same fact raises the score twice;
- a crash or refresh makes the user pay again for finished work;
- the page suggests the picks are proven to make money before a track record shows it.

**Constraints:** free data and tools only (Yahoo Finance, DuckDuckGo search, public PDFs), apart from the AI model. Runs spend AI credit, so they work on localhost only and are off by default, like the other agents. No accounts: preferences live in `localStorage`.

## 4. Decisions

**The user's**

- Screening and industry comparison use no AI.
- Keep the top 3 of each industry. The investor chooses the industries.
- Research covers fundamentals, technicals, documents, future growth, economy, news, order book, SWOT and analyst ratings. Crowd mood was dropped on 23 Dec 2026: no company in 15 checks had enough recent discussion.
- A confidence score is shown. The final list is the winners.
- The investor can add their own instructions.
- A few quick questions personalise the list.
- Research is saved and reused for 7 days, and a run has at most 10 companies.
- Fixed LangGraph pipeline with Deep Agents inside (option 2, section 18).

**The builder's, open to change**

- Industries are chosen before the comparison is shown. The result is the same with less to read.
- Ranking is against the whole industry, not only the screened companies, with a minimum standard.
- SWOT summarises findings and adds no points.
- Instructions steer research, never the score.
- Weights, cut-offs, time limits, file names, and the names of the three verdicts.
- One writer drafts the whole SWOT, after the specialists finish. Four separate SWOT agents would reread the same evidence at four times the cost.

## 5. The journey

```
 FREE, INSTANT, NO AI                         AI RESEARCH, PER COMPANY
┌──────────┐ ┌────────────┐ ┌─────────────┐  ┌────────────┐ ┌───────────┐ ┌─────────┐
│ 1 Screen │→│ 2 Map to   │→│ 3 Choose +  │→ │ 5 Research │→│ 6 Argue,  │→│7 Winners│
│          │ │ industries │ │ 4 top 3 each│  │   team     │ │ check     │ │         │
└──────────┘ └────────────┘ └─────────────┘  └────────────┘ └───────────┘ └─────────┘
   ~500          matches        up to 10        3 at a time     per company    0 to 10
```

1. **Screen.** The existing query editor and examples. The user removes companies they don't want.
2. **Map.** Matches are grouped by sector and industry: "Banks – Regional: 6 of 31 passed your screen".
3. **Choose.** The user ticks industries and answers two questions: how long they'd hold (under 1 year, 1 to 5, over 5) and how much risk they accept (low, medium, high). Optional box: "Anything we should look into?"
4. **Compare.** One table per industry with rank, figures and reasons. The top 3 are selected. The user may swap a company, up to 10 in total.
5. **Confirm.** "10 companies: 4 already researched, 6 new. About 12 minutes and 9 million tokens." Pressing Start is the approval to spend.
6. **Watch.** Each company shows its steps. Reports open as soon as each one is ready.
7. **Winners.** Ranked cards marked Top pick, Wait or Skip. If there is no top pick, the page says "Nothing here is strong enough today" and shows the closest.

## 6. Architecture

```
Browser  /ready-to-buy ─► Next.js API ─► Postgres (screener snapshot, runs, reports)
                              │
                              │ figures, technicals, scoring: TypeScript in lib/picks
                              │
                              └─ spawns: python -m picks_agent   (one process per run)
                                   RunInput on stdin
                                   progress lines on stderr
                                   one JSON file per finished company
```

**Run graph (LangGraph)**

```
START ─► brief(economy) ─┐
      ├► brief(industry A)┤
      └► brief(industry B)┴► collect ─► company(X) ┐
                                     ├► company(Y) ┼► finish ─► END
                                     └► company(Z) ┘   (3 at a time)
```

**Inside one `company` node: five steps, each saved to a file**

```
documents ─► team (Deep Agent: lead + 5 analysts) ─► challenge ─► check ─► write
```

**Who owns what**

| Part | Where | Job |
|---|---|---|
| Funnel, technicals, scoring | `lib/picks/*.ts` | All arithmetic. Pure functions, tested without a network. |
| Order, resuming, limits | `agents/picks/picks_agent/graph.py` | LangGraph |
| Reading and judging | `agents/picks/picks_agent/team.py` | Deep Agents |
| Storage | Prisma | Runs, reusable research, final reports |

**Why LangGraph saves companies while files save the steps inside.** A node that fails restarts from its beginning. Without files, a crash while writing would pay again for the whole research. Each step therefore asks "is my file there?" before doing any work.

**Checked on 22 December 2026** with the installed `langgraph` 1.3.5 and fake nodes, using the in-memory saver: `Send` fans out, `max_concurrency: 3` held at 3, and after one of five companies crashed, `invoke(None, config)` reran only that company. Phase 3 tried the SQLite saver: after the process was killed half-way, a second run repeated no finished step (`agents/picks/tests/test_graph.py`).

### Files

```
agents/picks/
  pyproject.toml
  picks_agent/
    __main__.py      stdin/stdout and progress
    contract.py      wire models (section 12)
    graph.py         the run graph
    company.py       the five steps and their files
    documents.py     find, download, check and split PDFs
    briefs.py        economy and industry briefs, with their cache
    team.py          lead and five analysts
    tools.py         search_documents, save_plan, save_findings
    challenge.py     the case against
    write.py         summary and SWOT
    limits.py        token ceiling; the rest is reused
    prompts.py
  skills/            one SKILL.md per analyst
  tests/
  runs/  cache/      gitignored
lib/picks/
  universe.ts  rank.ts  finalists.ts  technicals.ts  questions.ts
  score.ts  types.ts  agent.ts  run.ts  deps.ts  progress.ts  storage.ts
app/ready-to-buy/                 page, run/[id], run/[id]/[symbol]
app/api/picks/                    funnel, run, run/[id], run/[id]/resume
components/picks/
```

`pyproject.toml` depends on `sentiment-agent`, `equity-agent`, `langgraph>=1.3,<2` and `langgraph-checkpoint-sqlite>=3.2,<4`, with the same `deepagents`, `langchain` and `langchain-anthropic` ranges as `agents/equity`. A pip dry run showed the SQLite package fits the installed versions. Set up from `agents/picks`:

```
python -m venv .venv
.venv/Scripts/python -m pip install -e ../sentiment -e ../equity -e ".[dev]"
```

## 7. Stages 1 to 4: the funnel (no AI)

**Reuse:** `compileScreen` and `evaluateRow` (`lib/screener`), the `ScreenerMetric` table, `snapshotRowToPeerMetrics` (`lib/yfinance.ts`), `lib/peer-columns.ts` for labels and formats, `getOwnership`.

### Universe (`universe.ts`)

Read all `ScreenerMetric` rows. `readScreenUniverse` won't do: it strips sector and industry. If the table is empty, return a clear "the market snapshot is still loading" state and trigger the refresh the way `app/api/companies/screen/route.ts` does. Show the snapshot date. Say "the largest 500 or so companies", never "the whole market".

### Rank (`rank.ts`)

Each company is compared with **every** snapshot company in its industry.

| Part | Weight | Figures | Lenders and insurers |
|---|---|---|---|
| Quality | 35 | `roe`, `operatingMargin` | `roe`, `roa` |
| Growth | 25 | `revenueGrowth`, `earningsGrowth` | same |
| Value | 25 | `peRatio`, `priceToBook`, lower is better | same |
| Safety | 15 | `debtToEquity` lower is better, `freeCashFlow / marketCap` | part left out |

- A figure's points are the share of other companies beaten, 0 to 100, with ties counting half.
- A `peRatio` or `priceToBook` of zero or less is missing, not cheap.
- A part is the mean of its known figures. The rank score is the weighted mean of known parts, with the other weights scaled up.
- If fewer than 5 companies in the industry have a figure, compare that figure within the **sector** and label it "compared with its sector".
- Lender or insurer means `isFinancial(sector)` from `lib/portfolio/figures.ts`.
- Market cap is displayed and breaks ties. It earns no points: big is not the same as good.

### Finalists (`finalists.ts`)

`selectFinalists(rows, { industries, dropped, perIndustry: 3, max: 10 })`. A company qualifies when it:

- passed the screen, is in a chosen industry and was not removed;
- has at least 5 of its figures (4 for lenders and insurers, which have 6);
- made a profit (`netIncome > 0`);
- has a rank score of at least 50.

Take up to 3 per industry. If more than 10 remain, keep the best of each industry first, then fill by score. Every company left out gets one reason: `not_top_three`, `made_a_loss`, `too_little_data`, `below_average` or `over_the_limit`.

If more than 10 industries are chosen, ask the user to pick fewer.

**Shareholding** is fetched with `getOwnership` for companies in the compare tables only, and shown but not ranked. Yahoo gives insider and institution totals. Label insiders "mostly promoters". Pledges and foreign holding come later from documents, when they are found.

## 8. Technicals (`technicals.ts`, no AI)

**Input:** `getPriceHistory(symbol, 6 years, exchange)`, daily open, high, low, close and volume. Weekly and monthly bars are built from the daily ones: first open, highest high, lowest low, last close, summed volume. Leave the unfinished week or month out of trend signals.

**Calculated**

- Simple moving averages: 20, 50 and 200 days; 10 and 40 weeks; 10 months.
- RSI with 14 periods, Wilder's smoothing, daily and weekly.
- **Support and resistance:** over the last 250 days, a swing low is a day whose low is the lowest of the 5 days either side; a swing high mirrors it. Group swings within 2% of each other. A group touched at least twice is a level, at its mean price. Support is the nearest level below the price, resistance the nearest above.

**Signals, -2 to +2**

| Signal | +2 | +1 | 0 | -1 | -2 |
|---|---|---|---|---|---|
| Long trend: price against 200-day average | over +10% | +2 to +10% | within 2% | -2 to -10% | below -10% |
| Average cross: 50-day against 200-day | over +5% | +1 to +5% | within 1% | -1 to -5% | below -5% |
| Weekly trend | above rising 40-week average | above, flat or falling | – | below, flat or rising | below falling average |
| Monthly trend: price against 10-month average | – | above | – | below | – |
| Momentum: daily RSI | – | 50 to 70 | 40 to 50, or above 70 | 30 to 40 | below 30 |
| Room to move: distance to resistance against distance to support | 3 times or more | 1.5 to 3 | 0.75 to 1.5 | 0.4 to 0.75 | below 0.4 |

A band's lower limit belongs to it. "Rising" means the 40-week average is above its value 4 weeks ago. With no resistance above, room to move is +1. With no support below, it is -1. With neither, it is missing.

**Output:** the signals with a plain sentence each, the levels, series for the chart, and an outlook. Technical score = 50 + 25 × mean signal. Outlook: 60 or more bullish, 41 to 59 neutral, 40 or less bearish. Fewer than 200 daily bars means "not enough history" and no technical score.

RSI above 70 is explained as "has risen fast, may pause", not as a sell signal.

## 9. The research team

### 9.1 Briefs: study shared topics once

One economy brief per run, and one per industry in the run.

- Built by a `create_agent` researcher with `make_tools` from `sentiment_agent.tools` (12 calls at most).
- **Output:** up to 12 facts. Each has text, date, direction (`helps`, `hurts`, `mixed`), who it affects, and source ids.
- Checked with `review_with_trims` before being saved.
- **Cache:** `cache/briefs/<slug>.json`. Economy lasts 3 days, industry 7.
- A failed brief doesn't stop the run. Companies get "no industry brief available" and the gap is shown.

### 9.2 Documents: the person adds them

**Changed on 29 Dec 2026, at the person's request: nothing is searched for any more.** The free web search found 14 of 19 annual reports, 12 of 20 transcripts, 8 of 19 presentations and 3 of 22 shareholding patterns, and once took a German parent's report for the Indian company's. Notes elsewhere in this document about searching for documents describe the time before. The team still searches the web for news.

| Document | | Files |
|---|---|---|
| Annual report | **Required** | 1 PDF |
| Earnings call transcript | Optional | 2 PDFs |
| Investor presentation | Optional | 1 PDF |
| Shareholding pattern | Optional | 1 PDF, Excel (.xlsx) or CSV |
| Other documents, such as a rating report | Optional | 3 PDFs |

`lib/picks/document-slots.ts` and `WANTED` in `documents.py` hold this list; change both. A sample run needs no files.

1. **Adding.** `components/picks/documents-step.tsx` shows the places for every chosen company. Files are kept in `agents/picks/uploads/<symbol>/<kind>/`. Checks beyond two at once wait their turn (`lib/picks/take-turns.ts`).
2. **Checking** (`check_upload`). A file is refused if it names another company, is another kind of document, was made by a broker or an AI tool, is a foreign parent's annual report, or can't be read. An old date, a cover that names nobody or a very short annual report is accepted with a note. Other documents are never refused for their kind.
3. **No annual report, no research.** The button stays off, `POST /api/picks/run` refuses, and `run.ts` fails a company that has none, also on resume and retry. The agent's documents step stops the company before any AI step if the report is missing or can't be used. Research already paid for is still reused.
4. **Reading** with `parse_pdf` from `equity_agent.ingestion.parser`. Files in the person's own folder (`PICKS_DOCS_DIR`) are read too, but the page only counts files added on it.
5. **Splitting** into page files of at most 7,500 characters (`SourceRegistry` keeps only 8,000 of a page), each registered under a `file:` address, shown as plain text and never as a link. `mark_read` makes the checker use the stored text.

An optional document that wasn't added is said as a gap in the report, and evidence strength drops.

### 9.3 The team: one Deep Agent per company

Built with `create_deep_agent`. **Copy the shape of `equity_agent/agents/orchestrator.py` and `subagents.py`**, which already solve permissions, budgets and wrap-up.

**Lead.** Reads the company facts and the list of documents. Saves a short plan: what this business depends on, and what each analyst should focus on, including the investor's instructions. Delegates to all five analysts in one step. May run one follow-up round. Never researches, calculates or concludes.

| Analyst | Reads | Answers |
|---|---|---|
| `business-analyst` | annual report, transcripts, shareholding pattern; the web only when there is no annual report | Is profit backed by cash? Does management deliver on its promises? Are related-party dealings, auditor notes and pledges clean? Does it have an edge over rivals? |
| `growth-analyst` | transcripts, presentation, web | Order book or pipeline, expansion, targets and delivery, long-term vision |
| `news-analyst` | web, Yahoo headlines | Latest results, recent news, what drives it now, disputes and conduct |
| `impact-analyst` | the two briefs, annual report, web | How the economy, India's conditions, policy, demand, competition and the next 3 to 5 years reach **this** company |
| `crowd-analyst` | web only | What ordinary investors say on public forums, and what they worry about |

**Questions** live in `lib/picks/questions.ts` and travel in the input, so there is one list. Take the wording for growth, news, economy and industry from `AGENT_QUESTIONS` in `lib/portfolio/segments.ts` by importing it. New ones, each phrased so that yes is good for shareholders:

| id | Question |
|---|---|
| `cash_backed` | Over recent years, has reported profit turned into operating cash? |
| `management_delivery` | Has management done what it said it would in earlier calls and reports? |
| `governance` | Are the audit report, related-party dealings and promoter pledges free of serious concerns? |
| `advantage` | Does the company have an edge that rivals would find hard to copy, shown by facts? |
| `crowd_mood` | No longer asked (23 Dec 2026). Its code stays so that old reports load. |

**Crowd rules**

- Search for public pages from Reddit, ValuePickr and similar forums through the normal search tool. Don't scrape sites or use logins.
- Score it only with at least 3 pages from at least 2 sites in the last 90 days. Otherwise it stays null: "not enough discussion".
- Claims made in forums are opinions. They never support a finding outside this question.
- Reddit's official API reportedly needs approval and restricts commercial use, so it is not used.

**Closing step** (`closing.py`, after the five). Each question still blank is asked once more, in its own small call, of the pages all five have read, with search words and marks fixed in code. `clean_record` is asked again when a serious matter is unsaid. Quotes and figures must be on the pages, or the question stays as it was. Why: `docs/superpowers/research/2026-12-23-open-problems.md`.

### 9.4 Challenge: the case against

A separate agent with a fresh context gets the findings but not the analysts' reasoning, plus 6 web calls. Its job: "Find the strongest reasons this would be a bad purchase today." It returns up to 4 objections, each with severity 1 to 3, the question it disputes and its sources. No objections is an allowed answer.

### 9.5 Check

`review_with_trims(answers, red_flags, registry, model, callbacks, backend)` from `sentiment_agent.review` reads each claim against its pages. Turn objections into `Answer` entries with ids `objection_1` to `objection_4` so they are checked too. What the pages don't support is trimmed or removed. Count removals and show the number.

An answer refused whole is split into sentences and checked once more; it stays when its main fact is proven, with a mark no stronger than 1 or -1. Then code adds what a court has since done about the same sum, and gives each fraud flag its stage. Why: `docs/superpowers/research/2026-12-23-open-problems.md`, second round.

### 9.6 Write

One call with no tools, given only checked evidence and the code's figures, each with an id. It writes: a headline, why it could work, the case against, the future growth story, up to 3 points for each SWOT part, and what would change this view.

Follow `write_up` in `sentiment_agent/health.py` and reuse `problem_with`: a point that names no evidence, or uses a figure its evidence lacks, is dropped after one retry. The writer isn't told the score and must not say buy or sell.

## 10. Harness and context rules

**The aim: each model call sees only what it needs for its next decision.** These rules are what let a small, cheap model do this work.

| Rule | How |
|---|---|
| One company per context | Each company has its own Deep Agent and folder. Nothing about X can reach Y. |
| Long material stays in files | Documents are page files under `/docs`. Agents search, then open single pages. A whole report never goes into a prompt. |
| Search returns little | `search_documents(query, kind)` returns at most 5 passages. Reuse `search` and `window` from `equity_agent.tools.search`. |
| Findings go to files, summaries go up | `save_findings` writes full findings to `/workspace/findings/<domain>.json`. The lead sees five short bullets. |
| Saving is typed | The tool's arguments are the schema. A bad save returns a clear error so the model can fix it. Use `equity_agent/tools/save_tools.py` as the pattern. |
| Each analyst sees its own folders | `FilesystemPermission`: allowed reads first, then deny everything. The first match wins. |
| No spare tools | No shell, no file writing, no general-purpose subagent (see `_unavailable` in the orchestrator). |
| Skills hold the method | How to read an annual report belongs in `SKILL.md`. Prompts hold the task and the rules. |
| Stable text first | Rules and skill first, company facts next, changing text last. This helps prompt caching. |
| Wrap up before the limit | `WrapUp` replaces the history with what was read and leaves only the save tool. |
| Don't rely on summarising | Deep Agents summarise automatically near 85% of the context window. Treat reaching it as a fault: split the work. |

**Limits for each agent**

| Agent | Model calls | Other |
|---|---|---|
| Lead | 20 | 1 follow-up round |
| Analyst | 15, wrap up after 12 | 10 web calls |
| Challenger | 12 | 6 web calls |
| Writer | 4 | no tools |
| Whole company | – | 15 minutes |

**Reuse from `equity_agent.agents.limits`:** `Limits`, `Deadline`, `WrapUp`, `MarkUntrusted`, `TaskBudget`, `ReportProgress`, `NewRound`. Three things to know:

- `TaskBudget` expects the plan and findings at the paths in `save_tools.py`. Keep those paths.
- `WrapUp` tells the model to return a `SubAgentPointer`. Name our summary model the same, but define our own: the equity one allows only its own domains.
- The deadline uses a clock that starts with the process. Set it when a company starts, not when the run does.

**Models** come from the environment, never from code: `PICKS_MODEL` (falls back to `SENTIMENT_MODEL`) for analysts and briefs; `PICKS_LEAD_MODEL` (falls back to `PICKS_MODEL`) for lead, challenger, checker and writer. A stronger lead model with cheap analysts is the first thing to try if quality is poor.

**Tracing** with LangSmith is optional and off. It sends prompts and pages to an outside service, so the user must turn it on.

## 11. Scoring and verdict (`score.ts`, no AI)

Every item is scored -2 to +2. Group score = 50 + 25 × mean of its scored items.

| Group | Weight | Items | Scored by |
|---|---|---|---|
| Record | 15 | `fundamentalItems` from `lib/portfolio/figures.ts` | code |
| Price | 10 | P/E and P/B against the industry; P/E against its own history | code |
| Business | 10 | `cash_backed`; less certain: `management_delivery`, `governance`, `advantage` | code |
| Future growth | 25 | `order_book`, `guidance`; less certain: `expansion`, `vision` | agent |
| Technicals | 15 | section 8 | code |
| Company news | 10 | `latest_results`, `current_driver`; less certain: `news_flow`, `clean_record` | agent |
| Industry | 5 | `competition`; less certain: `demand`, `industry_future` | agent |
| Economy | 0 | less certain: `world`, `india`, `policy` | agent |
| Analysts | 5 | average rating, needs 3 or more analysts | code |
| ~~Crowd~~ | ~~5~~ | Dropped 23 Dec 2026. The other weights kept their size and add up to 95; totals and coverage are worked out from those 95. | |

**Only reliable answers count (user, 24 Dec 2026).** Repairs did not bring all 18 answers up to the target, so five answers of the agents that were right about 82% of the time in 23 graded reports count, and the rest are shown as "Less certain" and move no points (`isCounted`, `forScoring` in `score.ts`). Cash behind the profit counts only when code worked it out: the web app sends `cashYears`, `agents/picks/picks_agent/cash.py` marks it, no AI is asked or may change it, and `byCode` in the output says so. In older reports an AI gave that answer, so it is not counted there. The rule is applied when a report is shown, so older reports follow it too. The economy's weight went to news and industry. A grave open matter still takes 10 points off and rules out a Top pick, and a checked serious problem still means Skip.

This gives the agreed split: fundamentals and price 35, growth 25, technicals 15, news and economy 15, analysts 5, crowd 5.

**Price items:** the ratio against the industry median: 0.6 or less +2, up to 0.85 +1, up to 1.15 0, up to 1.5 -1, above -2. A loss-making company scores -2 on P/E. For its own history, reuse `pastPERatios` from `lib/sentiment/numbers.ts` with the same bands.

**Analyst rating** (Yahoo: 1 strong buy to 5 strong sell): 1.5 or less +2, up to 2.2 +1, up to 2.8 0, up to 3.5 -1, above -2.

**Total** = weighted mean of scored groups. There is none unless Record is scored, Future growth **or** Company news is scored, and scored groups hold at least 60 of the 100 weight.

**A grave matter still open** (a checked severity 3 objection to `clean_record`): that answer counts as -2 and 10 points come off the total, once. An open allegation (a `fraud_action` flag with `stage: "alleged"`) counts the same way, never twice, and also rules out a Top pick. Other objections move no points.

**Verdict, first match wins**

| Verdict | When |
|---|---|
| Not enough data | no total |
| Skip | total below 50, or a checked serious problem (auditor, fraud action, default, pledge) that is more than an allegation |
| Wait | total 50 to 64 |
| Wait | total 65 or more, but technicals below 45 or not scored, a checked severity-3 objection stands, or evidence is thin |
| Top pick | everything else |

Always show which rule decided it, for example "Strong company, but the price trend is falling".

**Evidence strength:** share of the weight scored. 85 or more strong, 70 to 84 partial, less thin.

**Personalising is instant.** Group scores are saved, so the page recalculates totals in the browser:

| Holding time | Record + Price + Business | Growth | Technicals | News + industry + economy | Analysts | Crowd |
|---|---|---|---|---|---|---|
| Under 1 year | 25 | 15 | 30 | 20 | 5 | 5 |
| 1 to 5 years (standard) | 35 | 25 | 15 | 15 | 5 | 5 |
| Over 5 years | 40 | 35 | 5 | 10 | 5 | 5 |

Within a column, groups keep the proportions of the first table. For "over 5 years", weak technicals no longer turn a top pick into Wait.

**Low risk** turns a top pick into Wait, with the reason shown, when market cap is under ₹20,000 Cr, beta (two years of weekly moves against the Nifty, `beta.ts`; Yahoo's own figure is wrong for Indian shares) is above 1.2, or a non-financial company's debt is above its equity (Yahoo's `debtToEquity` is a percentage, so above 100). **Medium** does so only for beta above 1.6. **High** changes nothing.

All weights and cut-offs are rules of thumb. Keep them in `score.ts` only.

## 12. Data formats

JSON uses camelCase. Python models extend `Wire` from `sentiment_agent.contract`. TypeScript mirrors them with zod in `types.ts`. **The two must match: a test loads the same sample file in both languages** (`agents/picks/tests/fixtures/company-output.json`).

```ts
// stdin: one per run
RunInput = {
  runId: string; today: string;             // YYYY-MM-DD, India
  previousRunId: string | null;             // reuse its finished steps on a retry
  instructions: string;                     // "" or up to 500 characters
  questions: { id: string; domain: Domain; text: string }[];
  companies: CompanyInput[];                // 1 to 10
}
Domain = "business" | "growth" | "news" | "impact" | "crowd"
CompanyInput = {
  symbol: string; exchange: "NSE" | "BSE"; name: string;
  sector: string | null; industry: string | null;
  evidence: { id: string; text: string }[];                    // the code's figures, in words
  headlines: { title: string; url: string; date: string }[];
}

// runs/<runId>/<symbol>/output.json: one per company
CompanyOutput = {
  symbol: string;
  answers: { questionId: string; score: -2|-1|0|1|2|null; reason: string; sourceIds: string[] }[];
  objections: { id: string; severity: 1|2|3; questionId: string | null; text: string; sourceIds: string[] }[];
  redFlags: { type: "auditor"|"fraud_action"|"default_or_downgrade"|"promoter_pledge"; detail: string; sourceIds: string[] }[];
  story: {
    headline: Point | null; whyItCouldWork: Point | null; caseAgainst: Point | null; futureGrowth: Point | null;
    strengths: Point[]; weaknesses: Point[]; opportunities: Point[]; threats: Point[]; wouldChange: Point[];
  };
  documents: { kind: string; title: string; period: string | null; status: "used"|"wrong_company"|"wrong_period"|"wrong_kind"|"unreadable" }[];
  sources: { id: string; url: string | null; title: string }[];  // null for the user's own files
  gaps: string[]; removedByReview: number; model: string;
  usage: { inputTokens: number; outputTokens: number; searches: number };
}
Point = { title: string; text: string; basedOn: string[] }
```

**Progress lines on stderr**

```
PROGRESS {"company":"ABC","step":"team","state":"working"}
PROGRESS {"company":"ABC","step":"output","state":"done"}      → read output.json now
PROGRESS {"company":"ABC","step":"output","state":"failed","error":"one plain sentence"}
```

Steps: `briefs`, `documents`, `team`, `challenge`, `check`, `write`, `output`. `parseStepLine` knows neither `company` nor `failed`, so write `parsePickLine` in `progress.ts`.

**Run folder**

```
runs/checkpoints.sqlite
runs/<runId>/input.json
runs/<runId>/<symbol>/{documents,team,challenge,check,write,output}.json
runs/<runId>/<symbol>/sources.json       # needs dump() and load() added to SourceRegistry
runs/<runId>/<symbol>/docs/<kind>/p007.md
```

Symbols can contain `&` (M&M) and `.`: check them with `isSymbol` before using one as a folder name, and refuse `..`. Write files to a temporary name and then rename, so a crash can't leave half a file that looks finished.

**Graph skeleton.** This is the pattern that was tested:

```python
class RunState(TypedDict, total=False):
    run_id: str
    companies: list[dict]                      # CompanyInput; keep state small, long text lives in files
    briefs: Annotated[list[str], operator.add] # paths, not contents
    finished: Annotated[list[dict], operator.add]  # {"symbol", "state"}

graph.add_conditional_edges(START, send_briefs, ["brief"])
graph.add_edge("brief", "collect")
graph.add_conditional_edges("collect", send_companies, ["company"])
graph.add_edge("company", "finish")
graph.add_edge("finish", END)

config = {"configurable": {"thread_id": run_id}, "max_concurrency": 3}
app.invoke(None if has_checkpoint else first_state, config, durability="sync")
```

`Send` gives a node only what you pass it, so include `run_id` and the brief paths. Use `SqliteSaver(sqlite3.connect(path, check_same_thread=False))`, because nodes run on several threads.

## 13. Storage and API

```prisma
model PickRun {
  id         String    @id @default(cuid())
  status     String    // running | done | stopped
  params     Json      // query, industries, horizon, risk, instructions, eliminated companies with reasons
  items      Json      // [{ symbol, state, step, reused, reportId, error }]
  createdAt  DateTime  @default(now())
  finishedAt DateTime?
  reports    PickReport[]
}

/// The paid part. Reused for 7 days when the instructions are the same.
model PickResearch {
  id              String   @id @default(cuid())
  companyId       String
  company         Company  @relation(fields: [companyId], references: [id], onDelete: Cascade)
  instructionsKey String   // "" or a hash of the trimmed, lower-cased instructions
  output          Json     // CompanyOutput
  createdAt       DateTime @default(now())
  @@index([companyId, instructionsKey, createdAt])
}

/// The result for one run: fresh figures and prices plus the research. Never edited, so it can be judged later.
model PickReport {
  id        String   @id @default(cuid())
  runId     String
  run       PickRun  @relation(fields: [runId], references: [id], onDelete: Cascade)
  companyId String
  company   Company  @relation(fields: [companyId], references: [id], onDelete: Cascade)
  score     Int?
  verdict   String
  price     Float?
  nifty     Float?
  report    Json
  createdAt DateTime @default(now())
  @@unique([runId, companyId])
  @@index([companyId, createdAt])
}
```

Add `pickResearch` and `pickReports` to `Company`. Splitting research from report means a reused company still gets today's price, technicals and score. The page shows both dates.

| Route | Does |
|---|---|
| `GET /api/picks/funnel?q=` | Compiles the query. Returns every match with sector, industry and rank, plus industry counts. No paging. |
| `POST /api/picks/run` | Checks access, cleans symbols (1 to 10), creates the run, reuses fresh research, starts the rest. Returns 202 and the run id, or 409 if another run is active. |
| `GET /api/picks/run/[id]` | Status, steps and finished reports. The page asks every 3 seconds while running. |
| `POST /api/picks/run/[id]/resume` | Continues a stopped run with the same id. |

- **Access:** add `"PICKS_RUN_ENABLED"` to the `switchName` type in `runAllowed` (`lib/sentiment/run-access.ts`) and guard both POST routes. Document the switch in `env.example`.
- **Starting Python:** `agentRunner("picks", "picks_agent", 120)`. Copy the `globalThis` trick from `lib/portfolio/deps.ts` so a dev reload doesn't forget a running job.
- **On `output` done:** read the file, check it with zod, save `PickResearch`, build and save `PickReport`, update the run's item. Handle these one at a time, or two updates to `items` can overwrite each other.
- **After a server restart:** a run marked `running` with no live process becomes `stopped`, and the page offers Resume. A Python process may outlive the server, so it holds a lock file in its run folder and Resume refuses while that process is alive.

## 14. Failures, cost and safety

| What goes wrong | What happens |
|---|---|
| One analyst fails | `TaskBudget` reports the gap. Its questions stay unanswered. |
| All five fail | The company fails with a reason. Others continue. |
| A company fails | The node records it and returns normally. "Retry failed" starts a new run with `previousRunId`, which copies its finished steps. |
| The process dies | Status becomes `stopped`. Resume reruns only unfinished companies, and only their missing steps. |
| Search is unavailable | An agent whose searches all failed counts as failed, not as "found nothing". |
| Yahoo has no price | The company is refused before any AI is used. |
| No documents found | The run continues with thinner evidence. |
| Token ceiling reached | Agents get no more model calls, unfinished companies are marked "stopped to save credit", and finished ones are kept. |

**Cost.** Your saved research runs used about 0.6 to 3.4 million input tokens per company (roughly three quarters cached) and took 2 to 6 minutes. This team has a different shape, so treat those only as a starting guess.

- `PICKS_MAX_INPUT_TOKENS`, default 15,000,000 per run. A small middleware checks the shared `UsageMetadataCallbackHandler` before each model call.
- The estimate shown before starting uses the average of the last 10 saved outputs. Before any exist, say "no estimate yet".

**Safety**

- Web pages, PDFs, forum posts and headlines are data. Wrap them with `untrusted`. Prompts say text inside is never an instruction.
- The investor's instructions are limited to 500 characters and given to the lead as "topics to look into". A test proves that "give this a high score" changes no score.
- Only http(s) links reach the page. Reuse the `source` rule in `lib/portfolio/types.ts`.
- Every page carries: "Research to help you decide, not investment advice. Not from a SEBI-registered adviser." Before opening this to the public, get advice on SEBI's research analyst rules. Verdict labels live in one file so they can be changed quickly.

## 15. Pages

**`/ready-to-buy`**: a stepper on one page: Screen, Industries, Compare, Confirm. Choices live in the URL (`q`, `drop`, `ind`, `pick`, `hold`, `risk`) following the "Tool pages" rule in `CLAUDE.md`. Instructions stay out of the URL, since links get shared.

**`/ready-to-buy/run/[id]`**

```
Ready to Buy · 22 Dec 2026        Holding: 1–5 years ▾   Risk: medium ▾
500 companies → 64 matched → 18 in your industries → 9 studied → 2 top picks

┌ 1  Company A                    TOP PICK      78 /100   Evidence: strong ┐
│ One-sentence headline.                                                    │
│ Fundamentals ████████  Growth ███████  Technicals ██████  News ███████    │
│ Main worry: one sentence.                                   Read report → │
└───────────────────────────────────────────────────────────────────────────┘
┌ 2  Company B                    WAIT          71 /100   Evidence: partial┐
│ Strong company, but the price trend is falling.                           │
└───────────────────────────────────────────────────────────────────────────┘
▸ 9 left out, and why
```

**`/ready-to-buy/run/[id]/[symbol]`**, in this order: verdict and the rule behind it; why it could work beside the case against, equally prominent; score parts that open to their items and sources; price chart with averages, support and resistance, with day, week and month views; future growth; news, economy and industry; SWOT; crowd mood; what would change this view; documents used and not found; sources.

**Reuse:** the screener query editor and examples, `PeerComparisonTable`, `components/charts/price-history-chart.tsx` if it can take overlay lines, `components/portfolio/parts.tsx`, `lib/format.ts`, `lib/colors.ts`. Add the page to the Tools menu in `components/site-header.tsx`.

Colour never carries meaning alone: each verdict also has a word. Pages must work on a phone.

## 16. Testing

- **Pure code:** `lib/picks/*.test.ts` with Node's test runner. Test every cut-off in sections 7, 8 and 11 on both sides.
- **Agents:** adapt `agents/equity/tests/scripted.py`, a scripted model that plays every role, and a fake search backend.
- **Must be covered:** resume after a crash at each of the five steps; a wrong-company PDF; an analyst that never saves; a page containing "ignore your instructions"; symbols with `&`; a lender; a loss-making company; a company with no documents; a run with no winners.
- **Before each phase ends:** `npm test`, `npx tsc --noEmit`, `npm run lint`, and pytest in each agent folder you touched. These don't depend on each other, so run them at the same time.
- **Real quality check, paid, with the user's yes:** five companies: a large bank, an IT exporter, a manufacturer with an order book, a loss-making new listing, and a small company with few documents. Read 20 claims against their sources. **At least 19 must be supported**, and none may come from another company's document.
- **Stability:** research one company twice. The total should move by 8 points or less. If it moves more, fix the questions before adding features.

## 17. Build phases

Each phase works by itself and ends with **a screen in the browser the user can try** (asked for on 22 Dec 2026), even when the phase is mostly backend. Phase 3 has `/ready-to-buy/run/[id]` on sample data, with runs kept in memory until phase 6. Phases 1 to 3 cost nothing to run.

### Phase 0: preparation
The portfolio health check is not committed yet, and this feature reuses it.
- **Done when:** the user has committed it, all existing tests pass, and there is a new branch.

### Phase 1: the funnel (sections 5, 7, 13, 15)
- **Build:** `universe.ts`, `rank.ts`, `finalists.ts`, the funnel route, and the page as far as the compare tables.
- **Done when:** a real screen leads to finalists; every company left out has a reason; reloading the link shows the same view; an industry with one weak company sends nobody; a bank is ranked without debt figures.

### Phase 2: technicals (section 8)
- **Build:** `technicals.ts` and a chart with averages, support and resistance, shown for finalists.
- **Done when:** RSI and averages match a hand-worked example in the tests; three real companies look right against a public chart; a new listing says "not enough history".

### Phase 3: the skeleton (sections 6, 12, 14)
- **Build:** the `agents/picks` package, contract, graph, step files, SQLite checkpoints, progress lines and the shared sample file. Every AI step returns canned data.
- **Done when:** a fake run of 5 companies finishes; stopping the process half-way and resuming repeats no finished step; the TypeScript and Python sides both accept the sample.

### Phase 4: documents and briefs (sections 9.1, 9.2)
- **Build:** `documents.py`, `briefs.py`, `fetch_bytes`, `file:` sources, and `dump`/`load` on `SourceRegistry`.
- **Done when:** scripted tests pass; a free command, `python -m picks_agent documents SYMBOL --name "FULL NAME"` (rules only, no model), shows what was found for five real companies; a wrong-company PDF is refused. A paid brief is tried once with the user's yes.

### Phase 5: the research team (sections 9.3 to 9.6, 10)
- **Build:** `team.py`, the skills, `challenge.py`, `write.py`, the token ceiling.
- **Done when:** scripted tests cover every row of the failure table; then, with the user's yes, one real company produces a full output and the user has read it.

**How it was built:** `steps.py` joins `team.py`, `challenge.py`, the checker and `write.py`. Analysts use a knowledge base (`knowledge.py`) in place of file access: `ask_documents` finds passages by keyword without AI, one small separate call answers from them, and code checks that every quote is on its page and every figure is in a quote. `ask_page` does the same for a web page. Only the short answer enters the analyst's conversation, because anything there is sent again at every step; `open_page` still gives a whole page, three times at most. The crowd analyst reads its forum pages itself. `python evals/retrieval.py [holdout.json]` (free) tests whether the right passage is found: 19 of 20 questions in normal analyst wording, 16 of 24 in a set that includes deliberately odd wording; the earlier search found 15 and 12. A list of same-meaning finance terms was tried and removed, because it found no more. First paid test (Emmvee, 22 Dec 2026, run `EMMVEE-ask-test`, same inputs): 827,691 input tokens against 1,734,476 before, 45,344 output against 30,314, score 65 against 67, 17 of 19 questions answered both times. But it mixed standalone and consolidated figures, because a passage lost its page's heading. Since then each page title says which accounts it holds, analysts and the challenger are told to use the consolidated ones, and `team.json` logs every question asked (`asks`). Tracing the other wrong answers, free, found: a long annual report crowded the call out of the 12 places (now at least 3 for each kind of document); analysts used words the report does not (skills now list usual report terms); and a claim the reviewer refused in an answer came back as an objection (now removed when it repeats a figure from the same page, and the reader is told).

**Companies word things differently.** When the passages lack the answer, the call that read them also returns `tryWords`, this company's likely wording, and code searches once more among passages not yet read (`ask`, `search_again`; the log keeps the words as `again`). Tried and removed: index cards, an AI pass noting ordinary terms for every passage. It took 447,787 input tokens for Emmvee alone, and about a third of the cards seemed filed a passage or two away. Search without AI, on three question sets: 28 of 30 on two lenders and an IT company (`evals/breadth.json`, written blind by agy), 19 of 20 (`holdout.json`), 16 of 24 (`retrieval.json`). **Meaning search and re-ranking: measured and dropped.** Right passage among 12, all 74 questions (the 50 blind ones): keyword 63 (47), bge-small-en-v1.5 55 (38), both fused 64 (45), fused then MiniLM re-ranked 63 (45). Preparing a large company took 6 to 8 minutes on this computer. Measure again before adding either.

**Paid check of 20 questions** (210,737 input tokens): 11 right, 3 partly, 2 not found, 4 wrong or unusable. The second search ran on 7 and solved 5. The bad answers mostly came from slices of tables: a larger row was not shown, a dash in one row was taken as nil, a heading was quoted for a figure. Since then: the reader gets the best 4 pages whole (`shown_to_reader`), about 21,000 to 25,000 characters a question against 15,500; a quote with none of the answer's figures counts as no answer and starts the second search; pages with part of the answer go along to it. Search is now 64 of 74. Repeated with these changes (335,142 input tokens): 9 right, 5 partly, 2 not proved, 4 wrong or unusable, so no better overall; answers to the same question also changed between runs. Part of it was a bug: any date in an answer counted as an unproved figure, which dropped the wording or the whole answer. Fixed since (`_figures_and_dates`: figures must be in a quote, dates on the quoted page), with refused quotes now logged. Third time, same questions, with that fix: Haiku 5.5 10 right, 6 partly, 1 not found, 3 wrong (348,511 in, 11,746 out, about $0.04); Sonnet 5.6 17 right, 2 partly, 1 not found, 0 wrong (371,475 in, 25,743 out, $1.00), though one side remark listed three subsidiaries where the page has at least seven. Graded by hand by Claude; one run each. **Decision (user, 22 Dec 2026): Haiku only, for reading too.** `PICKS_READER_MODEL` sets a separate model for questions to the documents only (web pages stay with PICKS_MODEL); empty means no change. `usageByModel` in each step's file gives the tokens to price a run. Full Emmvee run with Sonnet reading (`runs/EMMVEE-sonnet-test`, 22 Dec 2026): 1,049,019 in, 62,858 out, of which Sonnet 490,167 in and 31,535 out (about $1.30); 34 questions to documents and web pages. 17 of 19 answered, every figure is on a page it cites, no group and parent mix-up. Still weak, all in the Haiku analysts, not the reading: the 44% largest customer (page read, risk never asked about) is missing; India was left unanswered though pages were opened; five of 34 questions chased the promoter pledge; and being almost wholly domestic was scored as bad for `world`. Fixed since, not yet tried in a paid run: `CHECKS` in `team.py` are three risks code asks of every company before the analysts start (customer or borrower concentration, promoter pledges, disputed claims), given to the business analyst and the challenger and saved as `checks`; `Asked` in `knowledge.py` gives a repeated question its earlier answer free (all five pledge questions of that run would be caught); `save_findings` sends an analyst back once for a blank answer (not the crowd analyst); the impact skill says how to score `world` for a domestic company and that `india` is seldom blank. Further ideas, with sources: `docs/superpowers/research/2026-12-22-rag-options.md` (by agy; only the table advice has been checked). The credit limit and the 15 minutes are checked before every model call (`budget.py`); the clock starts at the first AI step. If the challenge, check or writing step fails, the company fails, and a retry repeats only that step. `python -m picks_agent research` spends credit; without `research` it uses free sample steps. `scripts/picks-input.ts` prepares the input for one company.

**Checked against LangChain's guides (22 Dec 2026)** ([retrieval quality](https://docs.langchain.com/oss/python/langchain/retrieval-optimization), [chunking](https://docs.langchain.com/oss/python/langchain/chunking), [RAG with Deep Agents](https://docs.langchain.com/oss/python/deepagents/rag), [evaluating RAG](https://docs.langchain.com/langsmith/evaluate-rag-tutorial)). Already here: small pieces searched and whole pages read, metadata on each passage, a second search with new words, checked answers, one agent per subject. Tried earlier and dropped after measuring: embeddings, fusion, re-ranking. Added, all without AI:
- **Query transformation:** `wording.py`, a glossary from everyday words to what reports print, weighted 0.7 beside the analyst's own words. Known questions 64 to 68 of 74. Blind, written by agy: 12 to 16 of 30, then, after widening it once, 17 to 18 of 30 on a second set. A modest gain; do not expect much more from adding terms.
- **Metadata:** 3 places are kept for the group's accounts when the parent's crowd in, group quotes come first, and an answer from the parent's accounts alone says so.
- **Answer validation:** `audit.py` reads the auditor's opinion by its legally fixed wording (right on all 5 reports; Haiku had called a clean one "not clean"). It is the fourth of `CHECKS`, and a red flag that contradicts a clean opinion is refused. When an answer's wording is dropped, the log now says which figures were not in the quotes (`leftOut`).
- **Evaluation:** `evals/answers.py` grades saved answers by code: correct, grounded, right page read, silent. Saved Haiku answers: 13 of 20 right as recorded, 16 with the audit reader (Sonnet's 18). It is a little kinder than grading by hand, which gave Haiku 10. `--live NAME` asks again and SPENDS CREDIT.
- **Regression tests:** `tests/test_regression.py` holds floors under every question set and the saved answers; sets whose reports are not on the computer are skipped. The search is also about 15 times faster.

**Haiku asked again (258,864 input tokens, about $0.03):** 15 of 20 right, so the new search alone did not raise the score. The new `leftOut` log showed why answers looked thin: 14 of 17 lost their wording to our own check, mostly over a figure that was printed on a page read but not quoted. Now `check` finds that printed line and adds it as a quote, ignores the numbers of notes, sections and forms, and leaves out only the sentence it cannot prove (`answered in part`). An answer from the parent's accounts alone is asked once more of the group's pages. The same saved answers, replayed free (`answers.py --replay haiku-2`): 16 of 20 right and wording kept for 16 of 17. The four still wrong: Premier's related dealings (no amounts), Capri's bad loans, Emmvee's cash conversion (parent only; the new second question should help, not yet tried) and past targets.

**Full Haiku run on IIFL Finance** (`runs/IIFL-haiku-test`): 607,600 input and 37,063 output tokens, 16 of 19 answered, every figure on its cited pages. But it had none of the company's documents: a run searches the web afresh, and that search missed the annual report the documents screen had found and saved. So it says nothing about the knowledge base. Fixed: `documents.find` keeps what passed its checks in `cache/documents/found/SYMBOL.json` and tries it after the new results, with every check again. IIFL's 533 pages now load without any search result.

**Second full Haiku run on IIFL Finance** (`runs/IIFL-haiku-test-2`), annual report loaded (533 pages): 951,823 input and 49,788 output tokens, 15 of 19 answered, 41 questions to the knowledge base (30 gave something), score 56 "Wait" (first run: 55). Read against the pages:
- `demand` is wrong: it gives the 189% growth of all NBFCs and the 46% share of public sector banks (s159) as IIFL's own. The figures are on the page, so neither the number check nor the reviewer caught it. A figure needs its subject checked, not only its presence.
- `cash_backed` is misleading: 1,241 Cr is the subtotal before loans were paid out; the statement's own total (s374) is 13,976 Cr used. Usual for a growing lender, but it must be said.
- The Rs 9,292 crore tax notice, the first run's main risk, is missing, though a page the team read (s575) names it. Nothing makes a run follow up a serious headline on a page.
- `governance` is blank although code handed over the clean audit opinion.
- Evidence still shows "strong" in both runs, because it only counts how much of the score has an answer.

**Five fixes from those runs** (2026-12-23, no AI used). `picks_agent/guards.py` holds the first three:
- Serious matters: `open_matters` finds notices, penalties and frauds of Rs 10 crore or more that a web page ties to the company and no answer mentions. The news analyst is sent back once, the challenger is told to look first, and what is still open becomes an objection (at most two; severity 3 from Rs 1,000 crore, which holds back a Top pick). Matters without an amount are not found.
- Whose figure: `whose` doubts a figure only when a short statement clearly about other firms is its only place on the cited pages and the sentence does not say so. The analyst is asked to correct it; if not, the sentence is dropped. The first version doubted many right answers, so changes must be replayed over the saved runs: 161 answers, 2 figures doubted, both wrong.
- Lender's cash: when a statement has one operating line before loans were paid out and one after, `cash_after_loans` asks for both, and code adds the final line if it is still missing.
- Governance: a blank answer is filled from the auditor's opinion (0 when clean, -2 when not) and says what was not settled.
- Evidence label (`lib/picks/score.ts`, `evidenceLimit`): thin when none of the company's own reports was read, which also holds back a Top pick; at most partial without the annual report or with a key question blank (cash, promises, governance, clean record). The page shows why. It applies to saved reports when they are shown.

**Third full Haiku run on IIFL Finance** (`runs/IIFL-haiku-test-3`, after the five fixes): 938,007 input and 48,417 output tokens, 14 of 19 answered, score 57 "Wait" (worked out with the second run's price and accounts figures, as the database was off), evidence partial. The tax notice and the court's stay are the first objection, found by the challenger; the news analyst still left them out after being sent back. Cash is given before and after loans, and governance is answered with the audit and the pledge. Found on reading: one wrong date (the 12.3% fall was on Monday 21 December, not the 22nd). Open: the notice does not touch the score: `clean_record` is 0 and company news rose to 75, because objections only hold back a Top pick. `vision` and `management_delivery` are newly blank; `world` and `industry_future` still are.

**After that run** (2026-12-23, no AI used): the closing step, fixed marks, the weekday check and the lower score for a grave open matter. The third IIFL run would now score 46 "Skip".

Fourth full Haiku run on IIFL Finance (`agents/picks/runs/IIFL-haiku-test-4`, 2026-12-23): 971,200 input and 47,212 output tokens, 17 of 19 answered (runs 2 and 3: 15 and 14), score 47 "Skip" (price and accounts figures from the second run; 58 without the rule and the flag).
- P1, P2: the notice is in `news_flow` (-1), `clean_record` (-1), the first objection (severity 3, placed on `clean_record`) and a red flag. The analysts found it themselves this time.
- P3: all five questions of the P3 table are answered. The closing step had only one blank to settle (`demand`), so it is barely tested and one run does not prove it steadier. `policy` was answered, then removed whole by the reviewer because one judgement in it was not shown.
- P4: the fall is dated 21 December, correctly.
- P5: marks still move: `india` went from -1 in three runs to 1, `demand` from 1 to 2.
- New: the notice was flagged `fraud_action`, so the page would say "regulatory action for fraud or manipulation" about a disputed tax notice. That overstates it, and the flag alone forces "Skip", whatever the 10 points do.
- New: `news_flow` and `clean_record` say the case is before the court but not that the court has stayed it. Only the objection does. (Fixed since, with the flag wording and the lost `policy` answer; see the research file, second round. Not yet tried on a paid run.)


**Search reworked on 29 Dec 2026:** a second search looks in every document, one page takes at most two of 14 places, broken lines prove figures, and three more checks (one-off profit, penalties, latest quarter) run for every company. Why and measurements: `docs/superpowers/research/2026-12-29-document-search.md`.

### Phase 6: scoring and wiring (sections 11, 13, 14)
- **Build:** migration, `score.ts`, `run.ts`, the run routes, the live progress page, reuse for 7 days.
- **Done when:** a real 3-company run works from the browser; starting it again reuses all 3 without spending; Resume works after stopping the server.

**How it was built (22 Dec 2026):** `run.ts` holds the run rules and takes everything outside through `RunDeps`; `run-store.ts` is the database; `prepare.ts` fetches every figure before any AI is used. Sample runs stay in memory, touch neither Yahoo nor the database, and have no score. Real runs need `PICKS_RUN_ENABLED=true`. Added routes: `run/access` (is research on, usual tokens) and `run/[id]/retry` (a new run of the failed companies).

- Research is reused only when the instructions **and the added files** are the same.
- 402 of the 500 snapshot rows carry a BSE ticker, and Yahoo often holds only weeks of prices for those. `longestListing` picks the exchange with the history, and every figure is read from it.
- This database has no Prisma migration history, so `migrate dev` would offer to reset it. Apply a new migration with `npx prisma db execute --file prisma/migrations/<name>/migration.sql`.
- If existing routes return a 404 page after the dev server was killed, delete `.next/dev` and start it again: the dev cache was damaged.
- First real run, Infosys: 1.21 million input and 32,000 output tokens, 12 minutes, 17 of 19 questions answered, 53/100 "Wait". The write-up alone took 6 minutes. The crowd answer rested on share-price pages, so the crowd analyst's rules now rule those out; not yet tried on a real run.

**First real three-company run** (23 Dec 2026, `b8f10558…`): IIFL 46 Skip, CGCL 67 Top pick, HEXT 57 Wait; 2.6 million input tokens, 5 minutes. Resume worked after a stop and a server restart. Starting it again to see all three reused was not tried. The results have errors that matter for a Top pick: see problems P9 to P13 in `docs/superpowers/research/2026-12-23-open-problems.md`. Code checks for all five were added the same day (section "Third round" there) and proven on the saved runs, not yet in a paid run.

**What an answer overlooked** (`overlooked.py`, 23 Dec 2026): a later loan or order book, and a target the answer says does not exist, are looked for on every page read, not only the cited ones. See "Fifth round" in the open-problems file.

**After the ten-company check** (23 Dec 2026): an annual report must name its company on pages throughout, not only on the cover (`documents.py`, `_is_its_report`); answers on conduct and expansion must be about that, and a mark on India needs its effect on the company (`guards.py`, `off_subject`, `no_effect`); the check step ends with one call that compares the parts of the finished report (`agree.py`). Reasons and results: `docs/superpowers/research/2026-12-23-ten-company-check.md`. A second paid run on five of them found fewer wrong answers and fewer blanks, but no more right ones, and faults in `agree` and `no_effect`: `docs/superpowers/research/2026-12-23-five-company-check.md`. They were repaired the same day, with fresher news and stricter marks: `docs/superpowers/plans/2026-12-23-five-company-repairs.md`.

### Phase 7: winners and reports (sections 11, 15)
- **Build:** the winners page, the report page, holding time and risk controls.
- **Done when:** changing holding time reorders the list with no network call; "no top pick" looks finished, not broken; the five-company quality check in section 16 passes.

**How it was built (25 Dec 2026):** plan and findings in `docs/superpowers/plans/2026-12-24-ready-to-buy-phase-7.md`. `winners.ts` ranks in the page; the run route adds `cards`. Reports saved before this day hold Yahoo's volatility, which is ignored, so for them the medium risk setting cannot change a verdict and the page says the figure is not known. Only new runs carry the screening counts and the "left out" list.

### Phase 8: track record
- **Build:** a page comparing every saved report with the Nifty 30, 90, 180 and 365 days later, by verdict, including the failures.
- **Done when:** returns match a hand-worked example. Until at least 50 reports are over 90 days old, the page says "too early to judge".

**How it was built (25 Dec 2026):** rules in `docs/superpowers/plans/2026-12-25-ready-to-buy-phase-8.md`. `/ready-to-buy/track-record` judges the verdict saved on the day, not today's re-scored one. `track-record.ts` holds the sums, `track-store.ts` fetches prices only for companies with a result due. No saved report is due before 21 Jan 2027, so the results were checked with real prices on made-up past dates.

**Later, not now:** scheduled weekly lists, a universe beyond 500, exchange filing feeds, Reddit's API.

## 18. Approaches

1. **One lead agent runs everything.** Flexible, but each run differs, cost is hard to limit, and many companies share one context. Hardest for a smaller model to build and debug.
2. **Fixed LangGraph pipeline with Deep Agents inside (chosen by the user).** Order, saving and limits are code. Judgement is left to agents. More setup at the start.
3. **A script chaining today's agents.** Fastest start, but the economy and industry are studied again for every company, resuming must be written by hand, and overlapping agents can disagree.

## 19. Open points

None of these blocks phases 1 to 3.

- **Most industries are small (measured 22 Dec 2026).** In the 500-company snapshot, 59 of 94 industries have fewer than 5 companies, holding 125 companies. With the screen `ROE > 15`, 69 of 236 matches were compared with their sector for at least one figure. The rule in section 7 therefore applies often. Whether to lower the limit of 5, or widen the snapshot, is for the user to decide.
- **Free search finds only some documents (measured 22 Dec 2026, rules only).** Of 5 companies (INFY, IIFL, MUTHOOTFIN, HEXT, CGCL): call transcript 3 (Hexaware's was for Q3 FY26, three quarters back, the oldest allowed), annual report 3 and presentation 3 (one of each was the user's own Muthoot file, not found by search), shareholding pattern 0. Broker notes, a sister company's report, a meeting notice and a third party's AI-made transcript were refused. Results change between runs, because the search service sometimes answers with nothing. The rule was to discuss exchange filings before phase 5 if fewer than 3 of 5 transcripts were found.
- **Document faults found on 25 Dec 2026 and fixed:** a foreign parent's report (an incomplete certificate chain and a slow site too, until downloads were removed on 29 Dec). See `docs/superpowers/research/2026-12-25-car-parts-companies.md`.
- **A long annual report is slow to read.** IIFL Finance's 533 pages took about two of the four minutes its search took. Pages are now kept in `cache/documents/pages`, so this happens once per file.
- **Weights are judgement, not evidence.** Phase 8 is how they can be tested.
- **Real time and cost for this team are unknown** until phase 5.

Library references: [Deep Agents context engineering](https://docs.langchain.com/oss/python/deepagents/context-engineering), [subagents](https://docs.langchain.com/oss/python/deepagents/subagents), [permissions](https://docs.langchain.com/oss/python/deepagents/permissions), [LangGraph checkpointers](https://docs.langchain.com/oss/python/langgraph/checkpointers), [Send](https://docs.langchain.com/oss/python/langgraph/graph-api-send-command), [fault tolerance](https://docs.langchain.com/oss/python/langgraph/fault-tolerance).
