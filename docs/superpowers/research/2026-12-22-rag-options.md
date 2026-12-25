# Document Search (RAG) Options for Indian Annual Reports

- **Date:** 2026-12-22
- **Scope:** Research only — no code changes, installs, model downloads, paid runs, or benchmarks executed.
- **Hardware & operational limits:** Windows, Python 3.13, 8 CPU cores, 16 GB RAM (~3 GB free), no GPU. Indian annual reports of 130–530 pages, table-heavy, multi-industry. Every cited figure must trace to a verbatim quote on a page. Low AI cost, one local user, Postgres already running.
- **Measured baselines (given):** local embeddings run at ~4 passages/s; an AI pass labelling every passage cost 448,000 input tokens for one company and was dropped.
- **Out of scope (being measured separately):** `bge-small-en-v1.5` local embeddings, BM25 + embedding fusion, and a MiniLM re-ranker.

---

## 0. What We Already Have

From reading [knowledge.py](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/knowledge.py), [documents.py](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/documents.py), [parser.py](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/equity/equity_agent/ingestion/parser.py), [tables.py](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/equity/equity_agent/ingestion/tables.py), [periods.py](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/equity/equity_agent/ingestion/periods.py), and [2026-12-22-ready-to-buy-design.md](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/docs/superpowers/specs/2026-12-22-ready-to-buy-design.md):

- **PDF ingestion (`parser.py`, `documents.py`):** `pypdf` extracts text and font-size fragments, splits two-page spreads (`_halves`), restores broken rupee glyphs (`_restore_rupee`), tracks printed page numbers (`_number_pages`), builds a chapter map from the contents page (`_chapters`), detects `consolidated`/`standalone` basis (`_basis`), removes repeated running headers/footers, and runs `periods.label_columns` to rewrite numeric rows as `Label | FY26: x | FY25: y`. Pages are split to `PAGE_CHARS = 7500`.
- **Table parsing (`tables.py`):** handles Excel/CSV (`openpyxl`, `csv`) including Screener exports and extracts declared rupee units (`money_unit`), **not** PDF tables directly.
- **Chunking & retrieval (`knowledge.py`):** fixed character slices (`PASSAGE = 1500`, `OVERLAP = 250`), broken at `\n` when possible (`_pieces`). `money_unit(text)` is computed on the **whole page** and prepended to the passage title (`(amounts in ...)`). Search runs custom BM25 over passage text + title with reciprocal-rank fusion (`1 / (10 + place)`) across up to 5 phrases, a 1.5x exact-phrase boost, and `EACH_KIND = 3` slots reserved per document kind within `SHOWN = 12`.
- **Grounded reader & verification (`knowledge.py`):** one small `create_agent` call (`ModelCallLimitMiddleware(run_limit=2)`) reads the 12 passages inside `<untrusted-web-page>` tags. Code verifies every quote appears verbatim (`_plain`) on its page (≥ 3 words) and checks `_numbers(answer) <= backed` before emitting the prose answer; otherwise it returns `quotes only`. When `found` is false, it allows one second search using `try_words`.
- **Eval suite (`agents/picks/evals/`):** 74 questions total across `retrieval.json` (24), `holdout.json` (20), and `breadth.json` (30), runnable free via [retrieval.py](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/evals/retrieval.py).

**Key gaps visible in the code:**
1. `_pieces` cuts blindly every 1,500 chars — it can split a table in half, separate column headers from rows, or mix two unrelated notes.
2. `pypdf` has no geometric table extraction; borderless/multi-line headers and misaligned columns rely on regex recovery in `periods.label_columns`.
3. Every `ask_documents` call returns only 1,500-char slices (not the surrounding table/note parent), so analysts must spend their scarce `OPENS = 3` whole-page budget when a table spills over a slice boundary.
4. `evals/retrieval.py` measures **page + quote retrieval** only — it does not measure answer faithfulness, unit/period accuracy, or consolidated-vs-standalone mix-ups.

---

## 1. Reading PDFs Better (Table Structure: Row, Column, Unit, Period)

| Tool | Approach | Licence | Peak RAM (typical CPU) | CPU Speed (est.) | Windows Fit | Table Quality & OCR |
|---|---|---|---|---|---|---|
| **`pypdf` (current)** | Stream text + custom `periods.label_columns` | BSD-3-Clause | Very low (<100 MB) | Very fast | Trivial (already installed) | Weak on complex/borderless tables; no cell grid; no OCR |
| **`pdfplumber`** | Pure Python over `pdfminer.six` geometric boxes/lines | **MIT** ([github.com/jsvine/pdfplumber](https://github.com/jsvine/pdfplumber), maintained through 2025–2026) | **Low (<200 MB)** | Fast (~80–150 ppm reported on digital PDFs) | Trivial (pure Python, zero native/PyTorch deps) | **Strong on ruled/grid tables**; fragile on borderless tables unless tuned; no OCR |
| **`pymupdf` / `pymupdf4llm`** | C-based MuPDF + lightweight ONNX GNN layout analysis (v2.x) | **AGPL v3.0** or paid commercial licence ([github.com/pymupdf/pymupdf4llm](https://github.com/pymupdf/pymupdf4llm), [pymupdf.io](https://pymupdf.io/), 2025–2026) | Low–moderate (~300–500 MB) | Very fast (~100–130 ppm) | Good (pre-compiled wheels) | Good Markdown/HTML table output; optional `rapidocr` plugin |
| **`Docling`** | IBM / LF AI & Data deep-learning layout + table-structure models (PyTorch/ONNX) | **MIT** ([github.com/docling-project/docling](https://github.com/docling-project/docling), 2025–2026; check individual model weight terms) | **Heavy (2–4 GB+)** | Slow on CPU (~3–8 ppm) | Poor for 3 GB free RAM; PyTorch bloat + model download locks | **Best** on nested/multi-page/borderless tables; built-in OCR |
| **`Marker`** | Surya deep-learning layout, OCR & Markdown/LaTeX | Code **Apache 2.0**; weights **modified AI Pubs Open RAIL-M** ([github.com/datalab-to/marker](https://github.com/datalab-to/marker), 2025–2026) | **Heavy (2–4 GB+)** | Slow on CPU (~2–10 ppm; GPU-oriented) | Poor for 3 GB free RAM | Very good layout/OCR; aimed at academic PDFs/math |

*(Benchmark/speed ranges summarised from [PyMuPDF docs](https://pymupdf.io/), [file2markdown.ai](https://file2markdown.ai/), and [parsebridge.com](https://parsebridge.com/) — treat CPU ppm as rough orders of magnitude, not guarantees on Indian annual reports.)*

**Takeaways for our limits:**
- **`Docling` and `Marker` are not viable** on 3 GB free RAM with no GPU: a 530-page annual report at ~3–8 ppm takes **1 to 3 hours** and risks OOM swapping.
- **`pymupdf4llm` is technically the best speed/RAM fit**, *but* Artifex dual-licenses the whole MuPDF/PyMuPDF/PyMuPDF4LLM stack under **AGPL v3.0**. If the app ever runs as a hosted/closed-source service, AGPL forces open-sourcing or paying for a commercial licence.
- **`pdfplumber` (MIT)** is the only safe, zero-GPU, low-RAM upgrade to run **selectively** on pages detected as table-heavy (e.g., Balance Sheet, P&L, Cash Flow, Notes with ≥ 3 numeric columns), keeping `pypdf` for fast narrative extraction and keeping our custom `_restore_rupee`, `_halves`, `_chapters`, and `_basis` logic (which generic converters do not handle for Indian filings).

---

## 2. Passages: Section Headings, Small-to-Big, and Whole Tables

**What the evidence shows on financial reports:**
- **Jimeno-Yepes et al. (Feb/Mar 2024), *"Financial Report Chunking for Effective Retrieval Augmented Generation"*, [arXiv:2402.05131](https://arxiv.org/abs/2402.05131):** Fixed-length chunking breaks tables and separates items from headers; chunking aligned to document layout elements (tables, section headers, itemized lists) significantly improves retrieval accuracy without fragile chunk-size tuning.
- **HiREC / LOFin (May 2025, ACL 2025 Findings), *"Hierarchical Retrieval with Evidence Curation for Open-Domain Financial Question Answering on Standardized Documents"*, [arXiv:2505.20368](https://arxiv.org/abs/2505.20368):** On standardized annual filings (SEC 10-Ks, ~146k docs), repetitive boilerplate and lookalike tables cause flat retrieval to return wrong-section near-duplicates. Retrieving hierarchically (document/section first → targeted passage → evidence curation) beats flat search.
- **FinMRAGBench (ACL, 2024–2025) and FinRAGBench-V ([arXiv:2505.17471](https://arxiv.org/abs/2505.17471), May 2025):** Flat chunks routinely miss multi-page financial answers (e.g., linking a cash-flow row to a footnote or risk factor). Parent-child stitching and section metadata matter more than tweaking overlap.

**Concrete mapping to our `knowledge.py` (zero new dependencies, zero extra RAM):**
1. **Whole-table preservation:** Keep a markdown/pipe table (header + unit line + rows) together as one atomic block up to a slightly higher ceiling (e.g. ~3,000 chars) instead of slicing mid-table at 1,500 chars.
2. **Heading & basis prefixing on every chunk:** `parser.py` already extracts `title` (chapter + font-size heading), `unit`, and `basis` (`consolidated`/`standalone`). Right now `documents.py` puts them in the page title, which helps, **but** mid-page subheadings (e.g. `NOTE 31. IMPAIRMENT ON FINANCIAL INSTRUMENTS`) are lost when `_pieces` slices at 1,500 chars. Carrying the last seen heading/note line into each child chunk fixes that directly for both BM25 and embeddings.
3. **Small-to-big (search child, show parent):** Index small chunks (~600–900 chars or individual table rows/paragraphs) for sharper matching, but pass the **parent block** (surrounding table/note, or full chunk with repeated header + unit) to the reader LLM. With `SHOWN = 12`, deduplicate by parent ID so multiple hitting rows of one table don't waste 5 of the 12 slots.

---

## 3. Exact Figures & NSE/BSE XBRL Filings

**Regulatory status (official circulars):**
- **SEBI Circular `SEBI/HO/CFD/CFD-PoD-2/CIR/P/2024/185` (Dec 31, 2024)** mandated **"Integrated Filing"** (Governance & Financials in unified XBRL format) for quarters ending Dec 31, 2024 onward, including RPT and statements of deviation.
- **NSE Circular `NSE/CML/2025/02` and BSE Notice `20250102-4` (Jan 2, 2025)** operationalised single-filing cross-exchange XBRL utilities.

**Terms of use, API, and scraping reality:**
- **No free public REST API:** Neither NSE nor BSE offers a free, open bulk API for corporate results or XBRL filings.
- **Commercial data licensing:** BSE publishes paid annual Information Products tariffs for corporate results/announcements feeds ([bseindia.com](https://www.bseindia.com/)); NSE licenses data feeds through NSE Data & Analytics ([nseindia.com](https://www.nseindia.com/)).
- **Scraping & anti-bot blocks:** Public website terms treat exchange data as proprietary for personal viewing; automated scraping faces Cloudflare/rate-limiting/rotating JSON routes and risks ToS/IP issues if redistributed or commercialised.

**Verdict on XBRL:**
- **Skip automated NSE/BSE scraping.** Unreliable (breaks on anti-bot walls) and risky under exchange terms.
- **Low-risk alternative ("later"):** Allow a user to **optionally upload** an XBRL/XML file (or Excel filing) downloaded directly from the company's IR site or exchange portal, parsed locally with standard XML/`lxml` (zero AI, exact Ind AS tags, units, and consolidated/standalone context built in). Because annual-report *narrative* items (auditor qualifications, disputes, order books, guidance) are not in financial-results XBRL, XBRL can only *supplement* document search — never replace it.
- **Structured store from PDFs:** Do **not** build an LLM-extracted database over all pages (already measured at 448k input tokens/company — too expensive). Instead, keep exact numbers in `tables.py` format only for uploaded Excel/CSV/XBRL files and already-structured Yahoo/Screener data in Postgres.

---

## 4. Storage for ~1,500 Passages per Company

At **~1,500 passages per company** and 384-dim `float32` vectors (like `bge-small-en-v1.5`), one company's entire embedding matrix is:
`1,500 × 384 × 4 bytes ≈ 2.3 MB` (and `10` companies in a full run = ~23 MB; even `100` cached companies = ~230 MB on disk). Exact dot-product search over 1,500 × 384 in NumPy takes **< 1 ms** on CPU.

| Option | Windows / Python 3.13 | Extra RAM | Hybrid (BM25 + Vec) | Multi-company / Joins | Needed at 1.5k/co? |
|---|---|---|---|---|---|
| **Plain files (`json` + `.npy`)** | Built-in / NumPy | ~2–5 MB/company | Keep existing BM25 in Python + NumPy cosine | Folder per company (already guarantees isolation!) | **Yes — simplest & fastest** |
| **`sqlite-vec`** | Pre-built `win_amd64` `py3-none` wheel on PyPI (works on 3.13; no ARM64 wheel) | ~10–20 MB in-process | Pair with SQLite FTS5 in one file | Easy single-file cache | Only if caching grows past ~50k passages |
| **`LanceDB`** | Rust core; if a 3.13 wheel lags for a release, `pip` needs Rust + MSVC Build Tools | ~30–50 MB (mmap) | Built-in FTS + vector hybrid | Good columnar metadata filtering | Overkill below ~100k vectors |
| **`pgvector` (in existing Postgres)** | Requires compiling the **server extension** on Windows with MSVC (`nmake /F Makefile.win`) or Conda-Forge (`pgvector-psql`) | Already running daemon (+index buffers) | Pair with Postgres `tsvector` | Best if relational joins with `ScreenerMetric` matter | **No** — heavy setup friction on Windows for zero search-speed win |

**Verdict:** **No vector database is needed.** At ~1,500 passages/company with strict per-company isolation (`runs/<id>/<symbol>/`), a plain `.npy` matrix beside `sources.json` (plus our existing BM25 index) gives <1 ms exact search, zero server setup, zero Windows build headaches, and trivial cache invalidation when `PARSER_VERSION` changes. Revisit `sqlite-vec` + FTS5 only if you later search across dozens of companies at once (> 50k passages).

---

## 5. Smaller / Faster Local Embedding & Re-Ranking Models

*(Note: `bge-small-en-v1.5`, BM25 fusion, and MiniLM re-ranking are excluded here because Claude is measuring them now.)*

### Embeddings (local CPU)

| Model | Params / Disk Size | Licence | Architecture / CPU Speed | Finance Evidence & Caveats |
|---|---|---|---|---|
| **`minishlab/potion-retrieval-32M`** ([HF](https://huggingface.co/minishlab/potion-retrieval-32M), released Jan 30, 2025; [Model2Vec](https://github.com/MinishLab/model2vec)) | ~32.3M static table (~32–130 MB depending on dtype) | **MIT** | Static token-lookup (no transformer layers); **orders of magnitude faster** than 4 passages/s on CPU | **Weak on negation & nuance** (no self-attention): cannot reliably distinguish "no promoter pledge" from "promoter pledge", or "consolidated" vs "standalone" context. Useful only as a fast first-pass candidate expander, never alone for finance QA. |
| **`sentence-transformers/static-retrieval-mrl-en-v1`** ([HF](https://huggingface.co/sentence-transformers/static-retrieval-mrl-en-v1)) | Static lookup (0 active transformer params) | **Apache 2.0** | Same static EmbeddingBag design; instant CPU encoding | Same negation/numeric blind spot as Potion; MRL supports compact dims. |
| **`mixedbread-ai/mxbai-embed-xsmall-v1`** ([HF](https://huggingface.co/mixedbread-ai/mxbai-embed-xsmall-v1)) | ~24M params (~96 MB FP32 / ~52 MB FP16) | **Apache 2.0** | Distilled transformer (MiniLM family), MRL + binary quant | Better contextual handling than static models; smaller/faster than 33M–110M models. No independent FinMTEB score verified here. |
| **`Snowflake/snowflake-arctic-embed-xs`** / **`-s`** ([HF](https://huggingface.co/Snowflake/snowflake-arctic-embed-xs), 2024) | ~22.6M (~86 MB) / ~33M (~130–140 MB) | **Apache 2.0** | Small retrieval-tuned BERT; faster than base/large on CPU (especially via ONNX INT8) | Strong general small-model retrieval; still general-domain. |

**Finance-domain insight ([FinMTEB, `arXiv:2502.10990`, Feb 16, 2025](https://arxiv.org/abs/2502.10990), EMNLP):** General-purpose small embedding models systematically drop on financial retrieval benchmarks (`FinanceBenchRetrieval`, `FiQA`, `FinDER`) because of jargon, abbreviations, dense tables, and numeric cues. Before swapping to a tiny model, **measure on our 74-question suite**: if static models (`potion-retrieval-32M`) miss negation/unit questions, the extra speed isn't worth the recall drop; conversely, **ONNX/INT8 quantization** of whatever contextual model wins Claude's benchmark is usually a bigger, safer CPU speedup than shrinking to static lookup.

### Re-rankers (local CPU, top ~30–50 candidates only)

| Model / Library | Params / Disk Size | Licence | CPU Latency (est., ~50 passages) | Notes |
|---|---|---|---|---|
| **`FlashRank`** (`ms-marco-TinyBERT-L-2-v2` default, [PyPI](https://pypi.org/project/flashrank/)) | ~4 MB (ONNX) | **Apache 2.0** | **~0.1–0.3 s** total (no PyTorch dependency!) | Ideal for 3 GB free RAM; English-only MS MARCO training (check Indian finance terminology!). |
| **`cross-encoder/ms-marco-TinyBERT-L-2-v2`** | ~4 MB | **Apache 2.0** | Very fast via ONNX / fast via PyTorch | Same tiny 2-layer cross-encoder; less dependency overhead via FlashRank. |
| **`BAAI/bge-reranker-v2-m3`** ([bge-model.com](https://bge-model.com/)) | ~568M (~2.27 GB) | **Apache 2.0** | Heavy (seconds on CPU for 50 long passages) | **Skip on 3 GB free RAM / no GPU** — disk/RAM footprint alone threatens swapping. |

---

## 6. LangChain / LangGraph / Deep Agents Parts vs Our Own Code

Important ecosystem changes (2025–2026):
- **LangChain v1 namespace split:** Classic retrievers such as `ParentDocumentRetriever`, `EnsembleRetriever`, and `MultiVectorRetriever` moved out of core `langchain` into **`langchain-classic`** (`from langchain_classic.retrievers import ...`) ([LangChain docs](https://docs.langchain.com/)). They still work for 1.x compatibility but are no longer where active development happens.
- **`langchain-community` sunset:** `BM25Retriever` lived in `langchain-community`, which LangChain is phasing out in favour of standalone partner packages or small local utilities.
- **`deepagents` (`langchain-ai/deepagents`):** Already gives us `create_deep_agent`, filesystem backends (`StateBackend`, `StoreBackend`, `FilesystemBackend`, `CompositeBackend`), and skill/todo patterns. Docs also describe rubric-based grounding middleware (`RubricMiddleware`) for self-checking drafts.

**What we would lose by replacing `knowledge.py` with LangChain retrievers:**
- `knowledge.py` is only **244 lines** with zero extra dependencies (`rank_bm25` not even needed!).
- Replacing it with `EnsembleRetriever` + `BM25Retriever` + `ParentDocumentRetriever` adds `langchain-classic`/`langchain-community` churn **and loses**:
  1. `EACH_KIND = 3` per-document-kind slot reservation (prevents a 500-page annual report from crowding out a 15-page transcript).
  2. `money_unit(text)` page-level unit propagation onto chunk titles.
  3. 1.5× exact-phrase boosting and `SMOOTH = 10` RRF tuned on `evals/retrieval.py`.
  4. `_plain` verbatim quote verification and `_numbers(answer) <= backed` gating.
  5. Single `try_words` retry loop and `untrusted(...)` prompt-injection tagging.

**Verdict:** **Keep our own `knowledge.py` retrieval logic.** Only reuse `deepagents` where we already do (orchestration, `FilesystemPermission`, `WrapUp`, `Deadline`).

---

## 7. Measuring Answer Quality (Beyond Page Recall)

`evals/retrieval.py` currently verifies *whether the right page & quote were returned*. To catch **bad answers** (wrong year, standalone vs consolidated mix-up, dropped unit, hallucinated arithmetic, misattributed quote), consider three tiers by cost:

| Method / Tool | What It Measures | AI Cost | Memory / CPU | Notes |
|---|---|---|---|---|
| **Deterministic code checks** (extend `knowledge.py` + `evals/`) | Verbatim quote match (`_plain`), numeric backing (`_numbers`), unit consistency (`Cr` vs `Mn` vs `Lakh`), period/FY presence, consolidated vs standalone match | **$0** | Negligible | **Highest ROI.** Catches the costliest financial errors deterministically. |
| **`vectara/hallucination_evaluation_model` (`HHEM-2.1-Open`)** ([HF](https://huggingface.co/vectara/hallucination_evaluation_model), Aug 2024) | Factual Consistency Score (0–1) of answer vs retrieved passages | **$0** (local) | **~110M params** (FLAN-T5-base trunk, **Apache 2.0**, ONNX-exportable) | Fast enough for local CPU batch evaluation; catches unsupported claims without API spend. Weak on multi-step arithmetic. |
| **`MiniCheck` (`FT5` / `Bespoke-MiniCheck-7B`)** ([arXiv:2404.10774](https://arxiv.org/abs/2404.10774), EMNLP 2024) | Sentence-level claim grounding (`LLM-AggreFact` benchmark) | **$0** (local) | `FT5`: ~770M (CPU feasible but slow); `7B`: needs Q4 quant + >4 GB RAM (**CC BY-NC 4.0** non-commercial!) | Better accuracy than 110M, but 7B violates our free-RAM limit and commercial-licence safety. |
| **`RAGAS`** / **`DeepEval`** / **`TruLens`** | Faithfulness (claim-decomposition ratio), Context Precision/Recall, Groundedness, G-Eval | **High** (LLM-as-judge: thousands of tokens *per question* — 74 Qs ≈ 100k–400k+ tokens per full run) | Minimal local RAM | Best used **only on small sampled subsets / major releases** with a cheap judge model (never on every edit). Note: `TruLens` shines for live telemetry, which a 1-user local app doesn't need. |

---

## 8. Summary Decision Table

| Idea | Problem It Solves | Evidence | Work | Memory & AI Cost | Risk | Verdict |
|---|---|---|---|---|---|---|
| **Whole-table + heading-carryover + parent-block (small-to-big) chunking** | Mid-table cuts, lost note headings/units, wasting `OPENS=3` on cut tables | `arXiv:2402.05131` (2024), `arXiv:2505.20368` (2025), direct code reading of `knowledge.py` | **Small** | 0 extra RAM, $0 AI | Low (easy A/B on 74 Qs) | **Do now** |
| **Surgical `pdfplumber` (MIT) fallback on table-heavy PDF pages** | Broken borderless/grid tables & column misalignment in `pypdf` | MIT licence, <200 MB RAM, active maintenance 2025–2026 | **Medium** | <200 MB RAM, $0 AI | Low–medium (slower PDF parse; cache by hash mitigates) | **Do now** |
| **Deterministic answer-quality checks + optional `HHEM-2.1-Open` eval script** | Blindness to unit/period/basis errors & unsupported prose | `HHEM-2.1-Open` Apache 2.0 (Aug 2024), existing `_numbers`/`_plain` helpers | **Small–Medium** | ~0 MB (code) or ~0.5 GB (HHEM eval only), $0 AI | Low (offline eval only) | **Later** |
| **Plain `.npy` vector sidecar + existing BM25 (skip vector DB)** | Persisting embeddings without DB bloat or Windows build issues | 1.5k × 384 f32 = 2.3 MB; <1 ms exact search | **Small** | ~2–5 MB/company, $0 AI | Very low | **Do now** *(if embeddings win Claude's eval)* |
| **`FlashRank` (`TinyBERT-L-2-v2`, 4 MB ONNX)** | Fast CPU re-ranking without PyTorch bloat | Apache 2.0, ~4 MB, zero PyTorch | **Small** | <100 MB RAM, $0 AI | Medium (English MS MARCO vs Indian finance jargon) | **Later** *(only if MiniLM is too slow/heavy)* |
| **Optional user-uploaded XBRL/XML filing parser** | 100% exact Ind AS figures without scraping | SEBI Circular Dec 31, 2024; NSE/BSE Jan 2, 2025 | **Medium** | Minimal RAM, $0 AI | Low (user supplies file) | **Later** |
| **Small contextual embedding (`mxbai-embed-xsmall-v1` / `arctic-embed-xs`) or ONNX INT8** | Faster than 4 passages/s CPU embedding | Apache 2.0, ~23–24M params | **Small** | ~50–100 MB, $0 AI | Medium (may lose finance recall) | **Later** *(compare after Claude's `bge-small` baseline)* |
| **Static embeddings (`potion-retrieval-32M` / `static-retrieval-mrl-en-v1`)** | Ultra-fast CPU encoding | MIT / Apache 2.0, Jan 2025 | **Small** | ~32–130 MB, $0 AI | **High** (blind to negation/nuance in finance) | **Skip** |
| **`PyMuPDF` / `pymupdf4llm`** | Fast PDF-to-Markdown tables | Fast, low RAM | Medium | ~300–500 MB | **High legal risk: AGPL v3.0** | **Skip** *(unless paying Artifex or staying strictly AGPL)* |
| **`Docling` / `Marker`** | Best complex table & OCR parsing | MIT / Apache+RAIL-M | Medium–Large | **2–4 GB+ RAM, ~1–3 hr/500p CPU** | **OOM / unusable speed** on this machine | **Skip** |
| **`pgvector` / `LanceDB` / `sqlite-vec` (today)** | Vector storage | Windows build friction (`pgvector` MSVC; `LanceDB` possible Rust) | Medium | Overhead for 2.3 MB data | Unnecessary complexity | **Skip** *(revisit `sqlite-vec` > 50k passages)* |
| **Automated NSE/BSE XBRL scraping** | Free structured quarterly numbers | No free public API; commercial tariffs; anti-bot | Large | Low RAM, $0 AI | **High legal/reliability risk** | **Skip** |
| **`bge-reranker-v2-m3` / `Bespoke-MiniCheck-7B`** | Higher accuracy re-ranking / checking | Strong benchmarks | Small | **>2.2–4 GB+ RAM**, slow CPU | OOM + CC BY-NC 4.0 (`MiniCheck-7B`) | **Skip** |
| **Replace `knowledge.py` with LangChain `ParentDocument` / `Ensemble` / `BM25Retriever`** | Standard library code | `langchain-classic` / `langchain-community` sunset | Medium | Dependency bloat | **Loses `EACH_KIND`, `money_unit`, quote/num checks** | **Skip** |
| **Full `RAGAS` / `DeepEval` / `TruLens` on every eval run** | Automated faithfulness metrics | Standard frameworks | Small–Medium | **100k–400k+ judge tokens / 74 Qs** | Cost blow-up & slow CI | **Skip** *(sampled releases only)* |

---

## 9. Top Three Recommendations (in Order)

### 1. Whole-table + heading-carryover + parent-block chunking (small-to-big)
- **Why first:** Directly attacks the worst failure modes we saw in `knowledge.py` (mid-table cuts, lost mid-page note headings, wasting `OPENS = 3`) with **zero new packages, zero extra RAM, and zero AI cost**.
- **Files it would touch:**
  - [knowledge.py](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/knowledge.py) (`_pieces`, `passages_of`, `Knowledge.find`, deduplication by parent block)
  - Optional minor metadata hook in [documents.py](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/documents.py) (keep `sources.json` backwards-compatible)
  - Tests in `agents/picks/tests/`
- **Free test to prove it:** Run `agents/picks/.venv/Scripts/python evals/retrieval.py` across all three files (`retrieval.json`, `holdout.json`, `breadth.json` — 74 questions total), measuring hit count, `"wording": "different"` hit count, and average returned chars.
- **Drop criterion:** Drop (or revert to current `_pieces`) if total hits on `holdout.json` + `breadth.json` (the 50 blind questions) do **not** improve by at least **+2 questions**, OR if average context sent to the reader exceeds **~18,000 chars** (12 × 1,500) without a corresponding hit gain.

### 2. Selective `pdfplumber` (MIT) table-extraction fallback on table-heavy pages
- **Why second:** Fixes row/column scrambling and misaligned multi-column financial tables at the source, while keeping `pypdf` speed on narrative pages and staying strictly MIT-licensed and under ~200 MB RAM.
- **Files it would touch:**
  - [parser.py](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/equity/equity_agent/ingestion/parser.py) (detect candidate table pages, e.g., ≥ 3 lines matching numeric-row heuristic; run `pdfplumber.extract_tables()` and fall back to existing `pypdf` + `label_columns` if empty/worse; bump `PARSER_VERSION`)
  - [documents.py](file:///C:/Users/ADMIN/Desktop/nebulionai/stockai/agents/picks/picks_agent/documents.py) (already caches per PDF hash — bump cache suffix `-2.json` → `-3.json`)
  - `agents/equity/pyproject.toml` (add `pdfplumber`, MIT)
- **Free test to prove it:** Re-parse one lender (`IIFL` or `CGCL`) and one IT report (`INFY`) from existing cached PDFs, time parse duration and peak RAM, inspect 5 core tables (P&L, Balance Sheet, Cash Flow, Stage 3 / Segment, Contingent Liabilities) for exact row+column+period alignment, and re-run `evals/retrieval.py` on `breadth.json` + `holdout.json`.
- **Drop criterion:** Drop if parse time more than **doubles** on a 500-page report (or peak RAM grows by > 300 MB), OR if table-page quote matches in `breadth.json` drop (because markdown pipe formatting breaks `_plain` / exact expectations) without improving numeric-alignment spot checks on those 5 core tables.

### 3. Deterministic answer-quality eval + optional offline `HHEM-2.1-Open` check
- **Why third:** Once retrieval stops missing/cutting tables, the remaining silent failure is a *wrong answer drawn from the right page* (wrong year, standalone vs consolidated, wrong unit). Deterministic code checks cost $0 and `HHEM-2.1-Open` (Apache 2.0, ~110M) runs locally only when invoked manually.
- **Files it would touch:**
  - New `agents/picks/evals/answers.py` (offline harness reading saved run logs or fixed mock/cached reader outputs; checks `_plain`, `_numbers`, unit consistency, `consolidated`/`standalone` basis match, and period tag; optional `--hhem` flag behind an extra install so normal venv stays tiny)
- **Free test to prove it:** Run deterministic checks over historical `runs/*/*/output.json` (zero AI calls) and manually inspect flagged errors; confirm ≥ 1 real issue class is caught automatically (false-positive rate < 20% on 20 spot-checked claims).
- **Drop criterion:** Drop the `--hhem` model if CPU runtime exceeds ~2 s/claim or RAM spikes > 1 GB during eval, or if it disagrees badly with human judgment compared to the free deterministic checks.

---

## 10. Architecture Sketch (Today vs Proposed)

```text
TODAY
=====
PDF (130-530p)
  -> pypdf + _halves + _restore_rupee + _chapters + periods.label_columns
  -> cache/documents/pages/<hash>-2.json  (PAGE_CHARS = 7500)
  -> sources.json + pages.json
  -> Knowledge._pieces (fixed 1500 chars, 250 overlap, title = page + money_unit)
  -> BM25 + RRF (5 phrases, EACH_KIND=3, SHOWN=12)
  -> Reader LLM (12 slices in <untrusted-web-page>)
  -> _plain quote check + _numbers <= backed -> answer or quotes-only
  -> evals/retrieval.py (page + quote hit only)


PROPOSED (minimal, MIT/Apache, 0 DB, ~3 GB free RAM safe)
==========================================================
PDF (130-530p)
  -> pypdf (fast text, _halves, _restore_rupee, _chapters, _basis)
  -> [if page looks table-heavy] pdfplumber (MIT) -> pipe table w/ header + unit
  -> cache/documents/pages/<hash>-3.json  (atomic table blocks + section headings)
  -> sources.json + pages.json  [+ optional user-uploaded XBRL/XML later]
  -> Knowledge: small child chunks (carry heading + unit + basis) -> parent block map
  -> BM25 [+ .npy bge-small/ONNX if Claude's eval proves it] + RRF (dedupe by parent)
  -> Reader LLM (top parent blocks, EACH_KIND=3, repeated header/unit intact)
  -> _plain quote check + _numbers <= backed + basis/unit guard -> answer or quotes-only
  -> evals/retrieval.py (74 Qs) + evals/answers.py (deterministic [+ optional HHEM])
```

---

## 11. What I Could Not Verify

- **Exact speed/RAM on *this* Windows machine** (16 GB RAM, ~3 GB free, no GPU) for `pdfplumber`, `pymupdf4llm`, `Docling`, `Marker`, `FlashRank`, or `HHEM-2.1-Open` on 130–530 page Indian annual reports — no installs or benchmarks were run.
- **Exact `nseindia.com` / `bseindia.com` Terms of Use wording** regarding low-volume *personal, non-commercial* downloads of individual public XBRL files (confirmed: no free public bulk REST API, paid commercial tariffs for redistribution/corporate feeds, and active anti-bot defenses; did not fetch the raw legal ToS pages verbatim).
- **Python 3.13 `win_amd64` pre-compiled wheel availability for the latest `lancedb` release** on PyPI right now (if absent for a patch version, `pip` falls back to Rust + MSVC compilation).
- **Exact `FiQA` / `FinMTEB` `nDCG@10` scores** for `mxbai-embed-xsmall-v1`, `snowflake-arctic-embed-xs`, and `potion-retrieval-32M`.
- **Exact `RubricMiddleware` API surface inside our installed `deepagents>=0.7,<0.8`** (not inspected).
- **Exact `HHEM-2.1-Open` accuracy on financial tables** (its headline benchmarks are summarization/RAG hallucination datasets, not Ind AS tabular arithmetic).
- **Per-model licence terms for Docling's downloaded weights** (Docling's code is MIT; individual bundled vision/table model weights should be checked before shipping any product).

---

## Key Sources Cited

- `arXiv:2402.05131` — Jimeno Yepes et al., *Financial Report Chunking for Effective Retrieval Augmented Generation* (Feb 5 / Mar 16, 2024): https://arxiv.org/abs/2402.05131
- `arXiv:2505.20368` — *Hierarchical Retrieval with Evidence Curation for Open-Domain Financial Question Answering on Standardized Documents (HiREC / LOFin)* (May 26, 2025, ACL 2025 Findings): https://arxiv.org/abs/2505.20368
- `arXiv:2505.17471` — *FinRAGBench-V* (May 2025): https://arxiv.org/abs/2505.17471
- `arXiv:2502.10990` — *FinMTEB: Finance Massive Text Embedding Benchmark* (Feb 16, 2025, EMNLP): https://arxiv.org/abs/2502.10990
- `arXiv:2404.10774` — *MiniCheck: Efficient Fact-Checking of LLMs on Grounding Documents* (Apr 16, 2024, EMNLP 2024): https://arxiv.org/abs/2404.10774
- `pdfplumber` (MIT): https://github.com/jsvine/pdfplumber
- `Docling` (MIT): https://github.com/docling-project/docling
- `PyMuPDF4LLM` (AGPL v3.0 / commercial): https://github.com/pymupdf/pymupdf4llm and https://pymupdf.io/
- `Marker` (Apache 2.0 code / modified Open RAIL-M weights): https://github.com/datalab-to/marker
- `SEBI/HO/CFD/CFD-PoD-2/CIR/P/2024/185` (Dec 31, 2024), NSE Circular `NSE/CML/2025/02` & BSE Notice `20250102-4` (Jan 2, 2025) — Integrated Filing XBRL
- `BSE` Information Products & `NSE` Data & Analytics: https://www.bseindia.com/ and https://www.nseindia.com/
- `sqlite-vec` (PyPI `win_amd64` `py3-none`): https://pypi.org/project/sqlite-vec/
- `Model2Vec` / `potion-retrieval-32M` (MIT, Jan 30, 2025): https://github.com/MinishLab/model2vec and https://huggingface.co/minishlab/potion-retrieval-32M
- `static-retrieval-mrl-en-v1` (Apache 2.0): https://huggingface.co/sentence-transformers/static-retrieval-mrl-en-v1
- `mxbai-embed-xsmall-v1` (Apache 2.0): https://huggingface.co/mixedbread-ai/mxbai-embed-xsmall-v1
- `snowflake-arctic-embed-xs` / `-s` (Apache 2.0): https://huggingface.co/Snowflake/snowflake-arctic-embed-xs
- `FlashRank` (Apache 2.0): https://pypi.org/project/flashrank/
- `bge-reranker-v2-m3` (Apache 2.0): https://bge-model.com/
- `HHEM-2.1-Open` (Apache 2.0, Aug 2024): https://huggingface.co/vectara/hallucination_evaluation_model
- `langchain-ai/deepagents`: https://github.com/langchain-ai/deepagents

REPORT DONE
