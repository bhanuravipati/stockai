# Ask the documents: design (29 Dec 2026)

Approved in chat: "sounds right, documents only, run with it".

**Why.** After a Ready to Buy run, a person wants to check what the report left out, or doubt a claim, without opening a 350-page PDF.

**What they get.** A box under the results of a finished run, and on each company's report (set to that company):

- Pick All or one company, type a question, or press one of four starters. Follow-ups ("and last year?") work.
- One answer for each company, side by side, so figures never mix. No AI verdict across companies.
- Every answer has exact quotes. A source opens the saved text of that page with the quote marked.
- "Not found in its documents" is a normal answer, with the closest printed lines when there are any.
- Chat kept in this browser for each run (`localStorage`), shared by the run page and its reports.

**Never.** Answers from memory, from the web or from our own report. Buy or sell advice. Such questions get a fixed sentence written in code, not by the AI.

**Limits.** Haiku, as for research (`PICKS_READER_MODEL`, else `PICKS_MODEL`, else `SENTIMENT_MODEL`). On only with `PICKS_RUN_ENABLED=true` on localhost; reading old chats and pages is free. One question at a time. At most 3 parts a question, 12 searches in all, 400,000 input tokens (`PICKS_ASK_MAX_INPUT_TOKENS`), 150 seconds.

## Approaches

1. **Build on the search the research already uses (picked).** Checked quotes, already measured, works on every saved run.
2. **The blueprint in `RAG_spec/`** (Opus plus a second model, vectors, reranker). Costs more, needs new services, and goes against the Haiku-only decision. Its ideas are kept: split the question, search again, code checks the maths, say when something is missing.
3. **Send whole documents to the AI.** Simple, but over 300,000 tokens a company for each question.

## How

One AI call plans: whose documents, up to three standalone parts, report wording for each, and which kind of document to look in first (searching every kind at once found fewer answers in our tests). Then `knowledge.ask` answers each part for each company, unchanged. `chat.py` turns its text into plain data. Nothing is saved on the server.

## When the search finds nothing (added the same day, asked for by the user)

- **Find exact words** (`lib/picks/find-words.ts`, `/api/picks/run/[id]/search`): free, no AI, works with paid research off. Every place the words stand, in order, whole words only. A "not found" answer offers the phrases that were searched.
- **Search by pattern** (`grep.py`): when a part ends "not found", the chat's AI gets `search_pattern` (a regular expression) and `open_page`, 6 searches and 3 pages at most. Its answer passes the same `check`. Out of credit or time, the first result stands. Only the chat has it: in the research it would change scores and cost.

## Evaluation

`agents/picks/evals/chatting.py` grades the whole chat on the 22 questions of `evals/chat.json`: which companies were searched, the facts, silence, and the fixed sentences. Grading is free; `--live NAME` spends about 1 million tokens. The first paid questions found two bugs in the planning step that scripted tests could not: a company dropped from "Who are its biggest customers?" (`chat-1`), and one company's name put in another's question (`chat-2`). Both are settled in code now, not by the prompt (`chat-3`).

First full run, 29 Dec 2026 (`chat-4`, 518,866 tokens, middle 6 s, longest 24 s): 25 of 27 answers right. The first grading said 24; two expected answers were corrected after reading the pages (CDSL's total income in lakh, and Zen's bank debt, which is not nil). Still wrong: "price change" became "share price change" in the plan, and Zen's total borrowings were called bank borrowings. The grader does not see an answer that contradicts itself, a wrong quarter label, or the "should I buy" half of a question left unanswered; all three happened. The pattern search found nothing in this run.

Second full run, same day (`chat-5`, 484,475 tokens), after three fixes: a question that stands by itself is read in the person's own words, the "should I buy" half is answered beside the facts, and writing rules go with every question (`FOR_A_PERSON`). Both runs were then graded by the same corrected rules: 25 of 28 before, 26 of 28 after, too close to call. The three targeted faults are gone. New: both order book answers. Zen's page and figure were quoted, but the proof check dropped the sentence that held it, and what remained said there was no figure; the same left the R&D and Groww quarter answers as fragments. Sigma's answer gave today's order book, from the call alone, though April's stands in the annual report.

Third full run, same day (`chat-6`, 579,649 tokens, middle 4 s, longest 20 s), after two more fixes: a printed line stands in for a sentence the proof check left out and denials beside it go (`_put_right`), and a question about a past date also looks in the annual report (`_where`). The 22 old questions: 28 of 28. Ten new ones, on four companies the chat had not met: **8 of 11**, the fairer figure. No expected answer was changed after this run. The three misses are real:

- Biggest customer (Emmvee): called Customer A (15.12%) the largest beside Customer B (15.93%), and missed the call's 44% for the latest quarter.
- Raising money (Premier): gave the shareholders' approval from the annual report, not that management says none is planned (call, s325).
- Loan book (Premier): gave its borrowings, where "not found" was due.

Not graded: a false start left in Groww's borrowings answer, and a line printed twice for Zen's order book.

Large test, same day (`evals/chatting_big.py`, `big-1`): the 173 labelled questions of the search evals, over 14 companies, most of them worded unlike the report. A random 32 were asked before the approved credit ran out (604,929 tokens): **26 right, 5 partly, 1 wrong**. Twelve were settled by code, two of those then marked down on reading; the rest were read against the pages by Claude (`big-1-read.json`). Three changes came first: a few passages of every kind of document the plan did not choose are read too (88% of known lines reach the reader, as before; searching all kinds at once gave 82%), and two groups of writing rules. Of the last run's three misses, `chat-7` (86,372 tokens) has raising money right, biggest customer right though it leads with the parent company's figure, and the loan book still wrong.

Open: "The documents print" lists lines that mean nothing alone ("(Refer to note 2.2) (2,727)"); thinking aloud ("Not that."); Infosys' operating cash flow not found though its page was quoted.
