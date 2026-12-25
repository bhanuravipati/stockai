# Small & Low-Cost Models for RAG and Factual Grounding (Reference Notes)

Date: 2026-12-23  
Status: **Reference only — no switch recommended.** The user has decided that research stays on **Claude Haiku**. These notes preserve the late-2026 model landscape for later comparison.  
Verification note: Direct HTTP requests were blocked in the sandboxed environment, so web pricing and benchmark numbers come from search grounding snippets retrieved on `2026-12-23`. Every item whose canonical page could not be opened directly is explicitly flagged **not verified** below, and every local code claim was verified directly from repository files on `2026-12-23`.

**Added by the main session:** re-ranking is not untested here. The spec (`2026-12-22-ready-to-buy-design.md`, "Checked against LangChain's guides") records that embeddings, fusion with them, and re-ranking were measured on this project and dropped. Prices and scores below come from search summaries, not opened pages.

---

## 1. Corrections to This Morning's Summary

Re-checking this morning's notes against search results and `agents/picks/picks_agent/knowledge.py` turned up **three important corrections**:

1. **`claude-haiku-5.5` is NOT confirmed on the Vectara Hallucination Leaderboard.** Search hits inside [`vectara/hallucination-leaderboard`](https://github.com/vectara/hallucination-leaderboard) (README updated Nov 30, 2026; search read `2026-12-23`) reference older Claude IDs (`claude-haiku-4-5-20251001`, `claude-sonnet-4-5-20250929`, `claude-sonnet-4-20250514`, `claude-opus-4-*`), **not** `claude-haiku-5.5`. Haiku 5.5's ~7.8% fabrication figure (metadata/DOI stress test) and ~23.9% SimpleQA Verified error rate come from **completely different tests** and must not be compared directly to Vectara HHEM percentages.
2. **Retrieval advice corrected against [knowledge.py](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/knowledge.py#L1-L398):**
   - **Is a reranker model currently in use?** **No.** There is no neural/cross-encoder reranker (no BGE, Jina, Qwen3-Reranker, or Cohere Rerank) anywhere in `knowledge.py`.
   - **What `knowledge.py` *does* already have** (this morning's note overstated it as plain BM25 top-12):
     - Overlapping passage chunks: `PASSAGE = 1500`, `OVERLAP = 250`, plus table-unit enrichment via `money_unit()` ([knowledge.py:28,65-82](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/knowledge.py#L28)).
     - BM25 scoring with a `1.5×` exact-phrase boost ([knowledge.py:101-116](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/knowledge.py#L101-L116)).
     - **Deterministic multi-phrase Reciprocal Rank Fusion (RRF):** sums `weight / (SMOOTH + place)` with `SMOOTH = 10` across `words[:MAX_PHRASES]` (`weight = 1.0`, `MAX_PHRASES = 5`) plus domain-glossary expansions from `report_words(words)` (`weight = GLOSSARY = 0.7`) ([knowledge.py:30,34,40,124-126](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/knowledge.py#L124-L126)).
     - Diversity & scope safeguards: keeps `EACH_KIND = 3` passages per document kind and `GROUP = 3` consolidated-account passages whenever standalone accounts appear in the top `SHOWN = 12` ([knowledge.py:29,31,128-132](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/knowledge.py#L128-L132)).
     - Whole-page expansion for reading: expands the top `WHOLE = 4` pages in full if `<= WHOLE_CHARS = 9000` so tables keep all rows ([knowledge.py:33,180-187](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/knowledge.py#L180-L187)).
     - Retry & scope escalation: one second search using `try_words` on `not found` / `not proved`, plus a `search_group` re-query when an answer cites standalone-only accounts ([knowledge.py:217-242](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/knowledge.py#L217-L242)).
     - Deterministic quote/number/date verification: `check()` checks verbatim normalized quotes on their pages, attaches missing printed lines for figures (`_line_for`), verifies dates against the full page, and drops unproved sentences ([knowledge.py:166-177,263-304](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/knowledge.py#L263-L304)).
     - Per the inline comment on [knowledge.py:28](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/knowledge.py#L28), `evals/retrieval.py` measured 33/44 answers found at top-8 and **35/44 at top-12** (9 missed before the reader sees them). Whether adding a neural reranker over a larger BM25+RRF candidate pool (e.g., top 30–40 → top 12) would recover any of those 9 misses is **untested**.
3. **Different benchmarks cannot be compared directly.** Section 3 separates each benchmark into its own table with explicit warnings about what it actually measures.

---

## 2. API Pricing Comparison (Per 1M Tokens, Read via Search `2026-12-23`)

| Model | Input ($/1M) | Cached Input ($/1M) | Output ($/1M) | Context | Source & Verification Status |
| :--- | ---: | ---: | ---: | ---: | :--- |
| **`claude-haiku-5.5`** *(current choice)* | **$0.10** *(≤100K)*<br>$0.50 *(>100K)* | **$0.01** *(≤100K)*<br>$0.05 *(>100K)* | **$0.50** *(≤100K)*<br>$2.50 *(>100K)* | 1M | [claude.com pricing](https://claude.com/pricing) & [Claude Platform Docs](https://docs.anthropic.com/) (cache write 5-min TTL: $0.125 ≤100K / $0.625 >100K). Direct page open: **not verified** (search snippet `2026-12-23`). |
| **`claude-sonnet-5.5` / `5.6`** *(reference baseline)* | $2.00 | $0.10 | $10.00 | — | [claude.com pricing](https://claude.com/pricing) (cache write 5-min TTL: $2.50, 1-hr TTL: $4.00). Mentioned in [env.example:18](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/env.example#L18). Direct page open: **not verified**. |
| **`gemini-2.5-flash-lite`** | **$0.10** | **$0.01** | **$0.40** | ~1.05M | [ai.google.dev pricing](https://ai.google.dev/gemini-api/docs/pricing) / [LiteLLM](https://docs.litellm.ai/). Newer `Gemini 3.1/3.5 Flash-Lite` listed around ~$0.25–$0.30 in / $1.50–$2.50 out. Direct page open: **not verified**. |
| **`gpt-5.4-nano`** *(2026-03-17)* | $0.20 | $0.02 | $1.25 | 400K | [openai.com API pricing](https://openai.com/api/pricing/) (50% Batch discount; +10% regional processing uplift). Direct page open: **not verified**. |
| **`gpt-5.4-mini`** *(2026-03-17)* | $0.75 | $0.075 | $4.50 | 400K | [openai.com API pricing](https://openai.com/api/pricing/). Direct page open: **not verified**. |
| **`DeepSeek-V4.1-Flash`** (`deepseek-flash`) | Off-peak: $0.15<br>Peak: $0.30 | Off-peak: **$0.003**<br>Peak: **$0.006** | Off-peak: $0.60<br>Peak: $1.20 | 1M | [DeepSeek API docs](https://api-docs.deepseek.com/) (peak: 01:00–04:00 & 06:00–10:00 UTC Mon–Fri excl. Chinese holidays). Direct page open: **not verified**. |
| **`Cohere Command R`** | $0.15 | — | $0.60 | 128K | [Cohere pricing](https://cohere.com/pricing) & aggregator summaries (`intrascope.app`). Native `message.citations` offsets. Direct page open: **not verified**. |
| **`Cohere Command R7B`** | ~$0.0375 | — | ~$0.15 | 128K | [LiteLLM pricing](https://docs.litellm.ai/). Direct page open: **not verified**. |
| **`amazon/nova-2-lite-v1:0`** | ~$0.30–$0.33 | — | ~$2.50–$2.75 | 1M | [OpenRouter](https://openrouter.ai/) / Bedrock summaries. Direct page open: **not verified**. |
| **`Qwen3-30B-A3B`** *(open-weight MoE, 3.3B active)* | ~$0.12 | — | ~$0.50 | 131K–262K | [OpenRouter](https://openrouter.ai/) / [Hugging Face `Qwen/Qwen3-30B-A3B`](https://huggingface.co/Qwen/Qwen3-30B-A3B). Exact live router price: **not verified**. |
| **`Qwen3-8B`** *(open-weight dense)* | ~$0.117 | — | ~$0.455 | — | Aggregator (`ferrolabs.ai`). Exact live price: **not verified**. *(Note: `Qwen3.5-9B` on Together AI quoted ~$0.17 / $0.25 via LiteLLM.)* |
| **`google/gemma-4-26b-a4b-it`** *(open-weight MoE)* | ~$0.06–$0.0765 | — | ~$0.23–$0.33 | 128K–256K | [DeepInfra](https://deepinfra.com/) / TypingMind summaries. Exact live price: **not verified**. |

*Note on current repo wiring:* [agents/picks/pyproject.toml:14](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/pyproject.toml#L14) currently installs only `langchain-anthropic`. [`__main__.py:47-49`](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/__main__.py#L47-L49) uses `init_chat_model(...)` for `PICKS_MODEL`, `PICKS_LEAD_MODEL`, and `PICKS_READER_MODEL`.

---

## 3. Benchmarks — Kept Separate (Do Not Cross-Compare)

Each table below measures a **different** skill. Never rank a score from Table B or C against a score from Table A.

### Table A — Vectara Hallucination Leaderboard (HHEM, short-document grounded summarization)

Source: [`github.com/vectara/hallucination-leaderboard`](https://github.com/vectara/hallucination-leaderboard) (README updated Nov 30, 2026; search read `2026-12-23`; raw README/CSV not opened directly — confirm live values on [Hugging Face Space](https://huggingface.co/spaces/vectara/leaderboard)).  
What it measures: how often a model inserts facts **not supported by a short source passage** when summarizing. Does **not** test Indian accounting tables, multi-page filings, crore/lakh units, consolidated vs. standalone scope, or structured JSON quoting.

| Model | Hallucination Rate | Factual Consistency | Answer Rate | Avg Summary Words |
| :--- | ---: | ---: | ---: | ---: |
| `antgroup/finix_s1_32b` *(finance/insurance domain model)* | **1.8%** | 98.2% | 99.5% | 172.4 |
| `openai/gpt-5.4-nano-2026-03-17` | **3.1%** | 96.9% | 100.0% | 144.4 |
| `google/gemini-2.5-flash-lite` | **3.3%** | 96.7% | 99.5% | 95.7 |
| `microsoft/Phi-4` | 3.7% | 96.3% | **80.7%** *(abstains more)* | 120.9 |
| `meta-llama/Llama-3.3-70B-Instruct-Turbo` | 4.1% | 95.9% | 99.5% | 64.6 |
| `deepseek-ai/DeepSeek-V4.1-Flash` | 4.2% | 95.8% | 99.9% | 108.2 |
| `google/gemma-3-12b-it` | 4.4% | 95.6% | 97.4% | 89.7 |
| `qwen/qwen3-8b` | 4.8% | 95.2% | 99.9% | 83.6 |
| `amazon/nova-2-lite-v1:0` | 5.1% | 94.9% | 99.6% | 94.1 |
| `ibm-granite/granite-4.0-h-small` | 5.2% | 94.8% | 100.0% | 107.4 |
| `google/gemma-4-26b-a4b-it` | 5.2% | 94.8% | 99.8% | 67.1 |
| `claude-haiku-5.5` | **not verified / not listed in retrieved table** | — | — | — |

*(Note: `antgroup/finix_s1_32b` is also discussed in Ant Group's Finix/Agentar finance/insurance evaluation paper on [arXiv](https://arxiv.org/), search read `2026-12-23`; exact paper ID **not verified**.)*

### Table B — Non-HHEM Tests Reported for `claude-haiku-5.5` (Cannot Compare to Table A)

| Test | Reported Score | What it measures | Source & Status |
| :--- | :--- | :--- | :--- |
| **SimpleQA Verified** | ~23.9% error/incorrect rate | **Closed-book** short factual trivia **without documents** — measures memorized knowledge, not RAG reading. | Third-party tracker (`suprmind.ai`, search read `2026-12-23`). Direct page open: **not verified**. |
| **Citation / DOI fabrication stress test** | ~7.8% (vs. ~20% for Haiku 4.5) | Generating verifiable bibliographic metadata/DOIs — **not** Vectara HHEM summarization. | Third-party blog (`truestandard.ai`, search read `2026-12-23`). Methodology & direct page open: **not verified**. |

### Table C — Other Grounding / RAG Benchmarks (Historical or Model-Specific, Cannot Compare to Table A)

| Benchmark | What it measures | Notes / Caveats | Source |
| :--- | :--- | :--- | :--- |
| **FACTS Grounding** (Google DeepMind / Kaggle) | Long-form responses grounded in up to 32K tokens, scored by LLM-judge ensemble | Earlier search snippets cited **older** models (`Gemini 2.0 Flash Experimental` ~83.6%, `Gemini 1.5 Flash` ~82.9%). No verified 2026 scores for `claude-haiku-5.5`, `gpt-5.4-nano`, or `gemini-2.5-flash-lite` were retrieved. | [arXiv](https://arxiv.org/) / [Kaggle FACTS Leaderboard](https://www.kaggle.com/facts-leaderboard) (`2026-12-23`; direct page open: **not verified**). |
| **Pleias-RAG-350M / 1B** (`HotPotQA`, `2Wiki`) | Tiny (<4B) open-weight RAG SLMs trained for Wikipedia-style inline citations | Strong for <4B parameter class on short multi-hop QA, **not** tested on dense financial filings or consolidated/standalone tables. | [Hugging Face](https://huggingface.co/) / [arXiv](https://arxiv.org/) (`2026-12-23`; direct page open: **not verified**). |
| **FinanceBench** | Real-world US SEC filing QA requiring exact numbers & table lookups | Relevant domain benchmark to emulate (your own `agents/picks/evals/` plays this role for Indian filings). | [Patronus AI](https://www.patronus.ai/) (`2026-12-23`; direct page open: **not verified**). |

---

## 4. Small Specialist Helper Models (Rerankers & Claim Verifiers)

Not currently used in `agents/picks/picks_agent/knowledge.py` (recorded for potential future evaluation):

### Rerankers (Between Retrieval and the Reader LLM)
- **`BAAI/bge-reranker-v2-m3`** — lightweight, multilingual, open-source cross-encoder; common baseline for local deployment ([Machine Learning Mastery](https://machinelearningmastery.com/), search read `2026-12-23`; exact license text on HF card: **not verified**).
- **`Jina Reranker v3` / `v3.5`** — listwise architecture with up to 131K context ([Machine Learning Mastery](https://machinelearningmastery.com/), `2026-12-23`; license has commercial restrictions — **not verified**).
- **`Qwen3-Reranker-4B`** — open-weight reasoning cross-encoder (`github.io` / `xerj.org` summaries, `2026-12-23`; direct HF card: **not verified**).
- **`Cohere Rerank v5`** — managed API, 32K context, semi-structured/JSON support (`peterindia.net` summary, `2026-12-23`; official Cohere docs & price: **not verified**).
- **`Voyage Rerank v3`** — managed API alternative (`futureagi.com`, `2026-12-23`; official pricing: **not verified**).

### Grounding / Verification Classifiers (Post-Generation Check)
- **`Vectara HHEM-2.1-Open`** (`vectara/hallucination_evaluation_model`, Apache-2.0) — compact cross-encoder scoring factual support of a hypothesis against a premise from 0 to 1 ([Hugging Face](https://huggingface.co/vectara/hallucination_evaluation_model), `2026-12-23`; direct page open: **not verified**).
- **`MiniCheck` / `Bespoke-MiniCheck-7B`** — frames claim-vs-source verification as classification rather than LLM-as-a-judge generation ([GitHub](https://github.com/) / [alphaXiv](https://www.alphaxiv.org/), `2026-12-23`; exact repo & benchmark table: **not verified**).
- **Retired:** **Patronus Lynx** (along with GLIDER, Percival, and Patronus AI's commercial eval API) was **retired** when Patronus pivoted to synthetic data and RL environments ([Patronus AI](https://www.patronus.ai/) / [agnost.ai](https://agnost.ai/), `2026-12-23`; direct page open: **not verified**).

---

## 5. Status & Takeaway for This Repo

- **No model change recommended:** Research stays on **Claude Haiku** as decided. Note that Haiku 5.5's ≤100K pricing tier ($0.10 in / $0.50 out / $0.01 cache read) is already tied with `gemini-2.5-flash-lite` on input cost, so the reader call design in [knowledge.py](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/knowledge.py#L1-L398) fits Haiku's cheapest tier well.
- **If revisited later:** Test candidates **only** on your own Indian-filing eval set (`agents/picks/evals/`), not on HHEM or SimpleQA alone. The two clearest future experiments would be: (a) a separate reranker over a larger BM25+RRF candidate pool (since no reranker is currently in `knowledge.py` and 9/44 retrieval misses happened upstream of the reader), and (b) comparing `gpt-5.4-nano` or `gemini-2.5-flash-lite` strictly on the `Found` JSON + verbatim-quote reader step.
