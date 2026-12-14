# Sentiment: company documents and critical questions — design

## Why

The sentiment report should cover every area a retail investor weighs before deciding to buy or sell, and its
evidence should come from the company's own words as well as the news around it. Today the agent only sees what a
general web search returns (news and blogs), the fact-checker cuts about half of its researched answers down
(9 of 18 on TCS), and it never reads investor presentations or earnings-call transcripts. Those documents hold the
guidance, segment numbers, the risks management admits and the hard questions analysts ask. With them the agent can
ask sharper, company-specific questions, the way an equity analyst would.

## Goals

- Find and read each company's latest earnings-call transcripts and investor presentation through web search.
- Pull the useful facts out of them once into a shared fact sheet, with every fact citing its document and page.
- Ask 5–8 critical, company-specific questions built from the fact sheet and the Yahoo figures, research them, and
  let the answers move the score.
- Check promises: what management guided in the earlier call against what was delivered.
- Read management's tone against the previous call.
- Show which investor areas the report covers well, thinly, or not at all.

## Non-goals

- Exchange filing feeds (BSE/NSE). Web search only, by the user's decision.
- Annual reports (300+ pages). Possible later.
- OCR for scanned PDFs. A PDF with no text layer is skipped and the report says so.
- Paid data services or paid libraries.

## Anti-goals

- A report that cites a document for the wrong company or an old quarter as if it were the latest.
- Critical questions that are generic ("Is competition a risk?"). Each must name a fact from the documents or figures.
- A run that fails because no document was found. Small caps often have none online; the run must go on without.

## Constraints

- Free or open-source libraries only. PDF text: `pypdf` (BSD). `pdfplumber` (MIT) only if tables need it.
  Not PyMuPDF (AGPL).
- Keep the current shape: Python agent researches, TypeScript scores and renders; reviewer checks every claim
  against the text it cites.
- Every paid run needs the user's yes.
- Old saved reports must keep rendering and scoring as they did.

## Approaches considered

- **A. Exchange filings (BSE/NSE).** Most complete and dated, but unofficial feeds that may block or change.
- **B. Web search for the documents.** No exchange dependence; patchier for small caps. **Chosen by the user.**
- **C. Both, filings first.** Not chosen.

For the critical questions: scored as their own area (chosen, my call: this is where a sceptical analyst earns their
keep), rather than shown beside the score as extra reading.

## The design

### 1. Finding the documents (code, plus one small model pick)

- Work out the latest reported quarter from today's date (Indian financial year; results land 2–7 weeks after the
  quarter ends; if the newest quarter's results are probably not out, use the one before).
- Run fixed searches, not agent-chosen ones: the latest and previous quarter's earnings-call transcript, and the
  latest investor presentation, e.g. `"<company> Q2 FY27 earnings call transcript pdf"`.
- Keep results that are PDFs (URL or title) and look like the right company. One model call picks, from the titles,
  URLs and snippets, which result is which document, or "none".
- At most 3 documents: latest transcript, previous transcript, latest presentation.

### 2. Reading them (code)

- The page reader accepts PDFs: size cap raised for PDFs (about 15 MB), text pulled page by page with `pypdf`.
- Check before use: the first pages mention the company's name and the quarter. A failed check drops the document
  ("found but it was for another company/quarter").
- Every page becomes a citable source, e.g. "TCS Q2 FY27 earnings call transcript, page 7", with the PDF's link
  plus `#page=7`. This fits the existing source table, and the reviewer checks a claim against that page's text.
- A PDF with no text on its pages (scanned) is skipped and named in the report.

### 3. The fact sheet (one model pass per document)

Each document is read once into a structured fact sheet; every entry cites its page source:
- guidance and targets (metric, target, period)
- reported figures (metric, value, period), segment numbers, margins, order book or deal wins
- initiatives and claims management makes
- risks management names
- analysts' questions on the call and whether management answered or sidestepped them
- tone: confident / steady / cautious, with the lines that show it

The fact sheet goes to every specialist in its prompt, so pages are read once, not once per specialist. Specialists
still search the web for what the documents don't cover (news, competitors, regulation, sentiment).

### 4. Promises and tone (part of the fact sheet step)

- Promise check: each guidance item from the previous call against what the latest call or presentation reports:
  kept / missed / too early, with both page cites.
- Tone: the latest call against the previous one (more confident / same / more cautious), plus how many analyst
  questions were sidestepped.
- Both feed the critical questions and are shown on the page.

### 5. Critical questions (new step and new scored area)

- A "sceptic" step reads the fact sheet, the promise check and the Yahoo figures and writes 5–8 questions specific to
  this company. Each names the fact that prompted it and why it matters to someone deciding to buy or sell.
  Example: "Management guided 25% margins last year and delivered 23%: why, and is the new target believable?"
- A researcher answers them from the documents and the web, scored −2..+2 like every other question, checked by the
  same reviewer.
- New area "Critical questions". Weights become: macro 10, edge 20, execution 20, financial health 15,
  valuation 20, critical questions 15.
- Each saved report stores its own area weights, so old reports keep theirs without special cases (this replaces the
  current old-weights check). Reports without stored weights use the old rules as today.
- With no documents found, the sceptic still writes questions from the figures and the web, and says so.

### 6. Coverage check (code)

A fixed investor checklist: business and edge, growth, profitability, debt and cash, management and governance,
ownership (promoter holding and pledges), valuation, news and sentiment, risks. Each item maps to the questions and
documents that cover it. The report shows each as covered / thin / not covered.

### 7. On the page

- New step "From the company's own documents" after Company: the documents found (with links and dates), the ones
  missing or rejected and why, fact sheet highlights, the promise table, the tone line.
- New step "Critical questions" before "Is the price right?": each question, what prompted it, the answer, score and
  sources.
- The verdict step adds the coverage checklist.

### 8. Cost and time

Reading up to 3 documents adds roughly 60–100k input tokens; sharing the fact sheet should cut some repeated web
reading. Expect a run to cost somewhat more than today (an estimate, to be measured), and take about a minute longer.

### 0. A stock-data MCP server the agent can query (added after the user's review; phase 1)

Today the agent gets the Yahoo figures only as one fixed block in its prompt and must search the web for any other
number ("how did margins move over eight quarters?"). Instead it gets data tools served by an MCP server.

- **Option chosen by the user: a TypeScript MCP server reusing `lib/yfinance.ts`**, so exchange handling, currency
  conversion and listing dedup are not written twice. Library: `@modelcontextprotocol/sdk` (MIT), stdio transport,
  launched per run by the Python agent. Any other MCP client (Claude Desktop, Claude Code) can use it too.
- **Tools:** financial statements (income, balance sheet, cash flow; annual and quarterly; ₹ Cr with margins and growth
  worked out), key ratios, peer comparison, price performance, Yahoo news headlines with dates, ownership (promoter and
  institutional holding where Yahoo has it; Yahoo has no pledge data). The document tools of phase 2 join the same server.
- **Every result is citable.** Each tool returns, besides its text, structured sources (title, link, text); the agent
  sees them numbered like web pages, the reviewer checks claims against that exact text, and news links become pages
  the agent may open.
- **Python side:** a small bridge on the official `mcp` Python library (MIT) turns the server's tools into the
  agent's tools, counts them against a per-specialist data budget, and records the sources. (`langchain-mcp-adapters`
  was not used: its tools are async-only and would not record sources or budgets.)
- **No server, no failure:** if the server cannot start, the run goes on with web search and the figures block, and
  the trace says so.
- Rejected: a Python MCP server on the `yfinance` library (rewrites tested Yahoo logic; figures could disagree with
  the app's), and plain tools calling the app's API (no reusable server).

## Delivery in phases (each works on its own)

1. Stock-data MCP server and the agent's data tools.
2. Documents: find, read PDFs, page sources, fact sheet, specialists use it, the documents step on the page; the
   document tools live on the MCP server.
3. Critical questions with promise check and tone; new area; weights stored on reports.
4. Coverage checklist.

Before and after phases 1 and 2, the same 3–5 stocks are run (paid, with the user's yes) to compare how many answers the
reviewer cuts, confidence, and tokens.

## Left to the builder

- Exact search wording and PDF-picking heuristics.
- Fact sheet field names, prompts, and how a long document is split if it exceeds the model's comfortable length.
- Layout details of the new steps, following the current page design.

## Calls I made (for the user to check)

- Critical questions are their own scored area with 15% weight; other weights shrink as listed.
- At most 3 documents per run; annual reports left out.
- Scanned PDFs skipped rather than OCR'd.
- Reports store their own weights from now on.
