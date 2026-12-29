# Local document reader on the ASUS TUF

<p class="sub">Integration design for Nebulion's Ready to Buy research · 25 December 2026 · <b>Draft for approval. Nothing in it has been built.</b></p>

## 1. Summary

Ready to Buy's analysts ask questions of a company's documents. Today Claude Haiku reads the matching passages and answers with exact quotes, and code checks them. This project adds a second reader: a free model running on the ASUS TUF. If its answer fails the checks, Haiku answers as it does now.

It is a separate tool with its own switch, off by default. It joins real research only if it passes the test in section 7, on the same 20 questions already used to grade Haiku.

| | |
|---|---|
| **Question to settle** | Can a local model take over some of Haiku's reading without more wrong answers? |
| **Machine** | ASUS TUF only: 16 GB memory, NVIDIA card. The HP is not used. |
| **First model** | `qwen3.5:4b-q4_K_M`, a 3.3 GB download, Apache 2.0 licence |
| **Backup reader** | Claude Haiku. No Opus and no Sonnet. |
| **AI cost of the first test** | $0. It reuses two saved sets of Haiku answers. |
| **Money it could save** | Little. The 20 questions cost about $0.04 on Haiku. The value is in learning whether local reading works, and in needing Haiku less. |

### What this takes from the hybrid routing document

| Idea in that document | Here |
|---|---|
| Code first, AI only where needed | Kept; the project already works this way |
| Check every local answer, retry once with the exact error | Kept |
| Pass failed items to a stronger model | Kept, but to Haiku instead of Opus |
| Stop using the local model when too much fails | Kept |
| Opus as planner and report writer | Left out. Research stays on Haiku. |
| OCR models, several local models, memory batching | Left out. One model does one job. |

## 2. Goals and limits

**Goals**

1. Compare three set-ups on the same questions: Haiku, local only, and local with Haiku as backup.
2. Count the dangerous case separately: a wrong answer that passes the checks, so Haiku is never asked.
3. With the switch off, leave today's research exactly as it is.
4. Work for any company and industry. No company names or sector rules in the code.

**Not goals:** replacing Haiku in planning, challenging, checking or writing; reading scanned pages; training a model; running on the HP or on a server.

**It would be a failure if** it saved a few cents and let more wrong figures into reports.

## 3. Ways to build it

| Approach | For | Against |
|---|---|---|
| **A. Local first, inside the existing question tool (recommended)** | Analysts notice no difference. Same search, same checks, fair comparison. | Small change to a central file, so the switch must be tested. |
| B. A second tool the analysts can choose | Most visibly separate | Haiku would decide when to use it. That adds tokens and makes the comparison unclear. |
| C. Point the existing reader setting at the local model | Almost no code | No backup when it fails. It would also put the local model into later steps that were not designed for it. |

In A the local reader is still a separate piece: its own file, its own switch and its own test command. Only one call connects it to the pipeline.

## 4. How it works

<div class="flow">
<div class="box">Analyst asks a question</div><div class="arr">↓</div>
<div class="box">Existing search finds the best passages <i>(no AI)</i></div><div class="arr">↓</div>
<div class="box hot">Local model on the ASUS reads them<br><small>answer + exact quotes + page ids</small></div><div class="arr">↓</div>
<div class="box">Existing checks <i>(code)</i><br><small>quote is on the page; figures are in the quotes</small></div>
<div class="split"><div><div class="arr">↓ passes fully</div><div class="box ok">Answer goes to the analyst</div></div>
<div><div class="arr">↓ fails twice, or any problem</div><div class="box alt">Haiku answers, exactly as today</div></div></div>
</div>

**A local answer is accepted only when all of these hold.** Otherwise Haiku is asked.

- The existing checks return `answered`. A partial answer, or quotes with no answer, goes to Haiku.
- It does not rest only on the parent company's accounts when group accounts exist. Haiku's path already handles that second search.
- The reply is complete JSON and was not cut off.

**One retry.** If a quote or figure fails, the local model gets one more try with the reason. "Not found", a time-out or a prompt that is too long goes straight to Haiku.

**Stop rule.** After at least 8 questions for a company, if more than half went to Haiku, the rest of that company goes directly to Haiku. This saves time when a document does not suit the local model.

**What the checks cannot see.** They prove that a quote is real and contains the figures. They do not prove that it answers the question: an industry's growth rate can be quoted correctly and presented as the company's. Haiku has the same weakness, but a smaller model may do it more often. The test measures this, and it has its own pass mark.

## 5. Setting up the ASUS

These steps are for Windows PowerShell. The project already runs on Windows, so WSL is not needed.

### Step 1: check the graphics card

```
nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv
```

| Card memory | Model to test |
|---|---|
| 4 GB | `qwen3.5:4b-q4_K_M`. Part may run on the processor, which is slower. |
| 6 GB | `qwen3.5:4b-q4_K_M` |
| 8 GB | `qwen3.5:4b-q4_K_M` first, then `qwen3.5:9b-q4_K_M` (6.6 GB) |

Keep at least 15 GB of disk free for the models, the project and its packages.

### Step 2: get the code

**The branch is not on GitHub yet.** Only `main` is there. On the HP, commit any work you want to take, then push it:

```
git push -u origin feature/equity-research
```

Then on the ASUS:

```
git clone https://github.com/bhanuravipati/stockai.git
cd stockai
git switch feature/equity-research
git switch -c feature/local-reader
```

### Step 3: copy the test documents

Git leaves out the saved company documents, and the test cannot run without them. Only 12 files are needed, about 9 MB. On the HP, from the project folder:

```
$e = "runs/e8a524e4-f76b-4f34-b371-c92efbe743d0"
$f = @("$e/EMMVEE", "$e/PREMIERENE", "runs/INFY-2026-12-22/INFY",
       "runs/EMMVEE-sonnet-test/EMMVEE") |
     ForEach-Object { "$_/sources.json"; "$_/documents/pages.json" }
$f += "IIFL", "CGCL" | ForEach-Object {
     "cache/company/$_/sources.json"; "cache/company/$_/pages.json" }
tar -cf local-reader-data.tar -C agents/picks $f
```

Move `local-reader-data.tar` by USB stick, and on the ASUS run:

```
tar -xf local-reader-data.tar -C agents/picks
```

Delete the tar file on both machines afterwards so that it is not committed.

### Step 4: install the project

Python 3.11 or newer is required; the HP uses 3.13. Use the same main Node version as the HP (v24.13.0).

```
npm ci
cd agents/picks
python -m venv .venv
.venv/Scripts/python -m pip install -e ../sentiment -e ../equity -e ".[dev]"
.venv/Scripts/python -m pytest -q
$env:PYTHONUTF8 = "1"
.venv/Scripts/python evals/answers.py --replay haiku haiku-2
```

The tests can take several minutes. Some may skip because their saved reports are not on this computer; that is fine.

The last command is free and uses no AI. It must print the two Haiku scores in section 7. If it does not, stop: the documents or the code differ from the HP's.

**Keys.** Copy `.env` by USB stick, never through git or chat. For Phase 1, leave out `ANTHROPIC_API_KEY`. The test does not need it, and without it nothing can be spent.

### Step 5: install the local model

Install Ollama from `ollama.com/download/windows`. Set these for your Windows user, then quit Ollama and start it again:

```
[Environment]::SetEnvironmentVariable("OLLAMA_NUM_PARALLEL", "1", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_MAX_LOADED_MODELS", "1", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_NO_CLOUD", "1", "User")
```

These allow one question at a time, one model in memory and no cloud models. Ollama listens only on this computer by default; leave that as it is. Then:

```
ollama pull qwen3.5:4b-q4_K_M
ollama run qwen3.5:4b-q4_K_M "Reply with the word ready"
ollama ps
```

`ollama ps` should show `100% GPU`. A CPU/GPU split still works but is slower. If it shows `100% CPU`, update the NVIDIA driver before going on.

## 6. The local reader

### Settings

| Setting | Value | Why |
|---|---|---|
| `PICKS_LOCAL_READER` in `.env` | empty = off, or a model tag | One switch. Off means today's behaviour. |
| `PICKS_LOCAL_PASSAGES` in `.env` | `4` or `all` | The test decides which. |
| Prompt space (`num_ctx`) | 8,192 for 4 passages; 16,384 for all | Room for the prompt and the answer |
| Longest answer (`num_predict`) | 1,000 tokens | Room for three quotes |
| Temperature | 0 | Steadier answers |
| Thinking (`think`) | off | Faster. An old bug that ignored the JSON format in this mode is reported fixed, so use a current Ollama version. |
| `shift` and `truncate` | false | Ask Ollama for an error when a prompt is too long, instead of a silent cut |
| Time limit | 60 seconds a question | Then Haiku |
| Longest wait for a turn | 20 seconds | Analysts work side by side but the model takes one question at a time |

**Why two passage sizes.** On the 17 questions that need AI, Haiku is shown 27,402 characters in the middle case and 35,778 at most. The best four passages come to 5,370 and 5,906. Fewer passages are faster and easier for a small model, but may miss the answer. The ASUS's card may handle both, so the test runs both.

### The request

It uses Ollama's own web address on the same computer through `httpx`, which is already installed. No new Python package is needed.

```
POST http://127.0.0.1:11434/api/chat
{
  "model": "qwen3.5:4b-q4_K_M",
  "stream": false, "think": false, "truncate": false, "shift": false,
  "keep_alive": "5m",
  "format": <JSON schema: found, answer, quotes[pageId, text], tryWords>,
  "options": {"num_ctx": 8192, "num_predict": 1000, "temperature": 0},
  "messages": [system: the same instructions Haiku gets,
               user: question + passages marked as untrusted text]
}
```

All four fields are required in the schema, so a missing quote is an error and not an empty list.

### The logic

```
def try_local(reader, registry, question, passages, log):
    """A fully proved answer, or None: then Haiku is asked."""
    error = ""
    for attempt in (1, 2):
        try:
            found = reader.read(question, passages, error)
        except LocalProblem as problem:     # off, slow, too long, cut, bad JSON
            return refuse(log, problem.reason)
        notes = {}
        text, result, *_ = check(registry, passages, found, notes)
        if result == "answered" and not notes.get("parentOnly"):
            return accept(log, text, attempt)
        if result == "not found":
            return refuse(log, "not found")
        error = what_failed(result, notes)  # the exact quote or figure
    return refuse(log, result)
```

`check` is the function Haiku's answers already go through. It is not copied or loosened.

### Changes in the project

Paths starting `picks/` are inside `agents/`.

| File | Change | Phase |
|---|---|---|
| `picks/picks_agent/local_reader.py` | New. The request, the retry and the reasons for passing on. | 1 |
| `picks/tests/test_local_reader.py` | New. Uses a fake Ollama, so it runs anywhere. | 1 |
| `picks/evals/local_reader.py` | New. Runs the test and saves the results. | 1 |
| `picks/evals/recorded/local-*.json` | New. Answers in the same form as Haiku's, so `evals/answers.py` grades them unchanged. | 1 |
| `app/ready-to-buy/local-test/page.tsx` | New. The results screen. | 1 |
| `picks/picks_agent/knowledge.py` | `ask` gets an optional `local` reader and tries it first. | 3 |
| `team.py`, `steps.py`, `__main__.py` in `picks_agent` | Pass the reader through. Read the switch once, at the start. | 3 |
| `env.example` | The two new settings, empty | 3 |

Questions about web pages, the closing answers and every later step stay on Haiku.

## 7. The test

### Today's scores

The 20 questions are in `evals/answers.json`. Code answers 3 without AI, so a model reads for 17. These are the saved Haiku answers under today's checks, re-run for this document:

| Saved Haiku run | Right | Partly | Silent | Wrong | Quotes on the page | Right page read |
|---|---|---|---|---|---|---|
| `haiku` | 16 | 1 | 1 | 2 | 20/20 | 18/20 |
| `haiku-2` | 16 | 0 | 0 | 4 | 20/20 | 17/20 |

The same model made 2 wrong answers in one run and 4 in the other. A difference of one or two questions therefore proves little.

### What is compared

| Set-up | How | AI cost |
|---|---|---|
| **Haiku** | The saved answers above | $0 |
| **Local only** | Local answers, including "no answer" when the checks refuse | $0 |
| **Local + Haiku** | Local answers that were accepted. For the rest, the saved Haiku answer to that question. | $0 |

Each local set-up runs three times, with 4 passages and with all of them. The **worst** of the three runs counts. At the published speeds, one run should take a few minutes; that is an estimate until it is measured on this ASUS.

### What is measured

| Measure | Meaning |
|---|---|
| Right / partly / silent / wrong | Same grading code as Haiku |
| **Wrong but accepted** | Passed the checks, graded wrong, never reached Haiku |
| Share sent to Haiku | Of the 17 questions, with the reason for each |
| Seconds a question | Middle and slowest |
| Prompt length | Counted by Ollama and compared with what was sent, to catch cuts |
| Memory | Card and system memory at the peak |

### Pass marks, fixed before the test

**Local + Haiku** passes only if every line holds, using the `haiku` run as backup:

| Measure | Pass mark |
|---|---|
| Right | At least 16 of 20 |
| Wrong | At most 2 of 20 |
| Wrong but accepted | At most 1 |
| Sent to Haiku | At most 8 of 17 |
| Middle time a question | At most 20 seconds |

The result with `haiku-2` as backup is shown too, for information. If both passage sizes pass, use the one with fewer wrong answers, then the faster one.

### The second test

Twenty questions are a small sample, and 13 of them are about one company. A set-up that passes therefore faces new questions before it touches real research:

- Choose one industry, then take its companies from the screener.
- Write 20 questions and their correct answers from the documents **before** any model sees them.
- Run Haiku once for the comparison, about $0.04, **only after your yes**.
- Pass mark: no more wrong answers than Haiku, at most 1 fewer right, at most half sent to Haiku.

## 8. The screen

`/ready-to-buy/local-test`, on this computer only. It reads saved results and cannot start a run or spend anything.

```
Local reader test                       qwen3.5:4b · ASUS · 4 passages

               Right  Partly  Silent  Wrong   To Haiku   Time   Cost
Haiku            16      1       1       2        -        -      *
Local only        .      .       .       .        -        .      $0
Local + Haiku     .      .       .       .        .        .      *

Wrong but accepted: .        Result: PASS / FAIL, with the line that failed

Question                               Haiku    Local    Used
> What was revenue in FY26 and FY25?   right    right    local
> Are any shares pledged, by whom?     right    refused  Haiku
    opens to show both answers, their quotes, and why it was passed on
```

The dots are filled by the test. `*` is worked out from the saved tokens where they exist, and says "not recorded" where they do not.

## 9. Phases

Each phase ends with something to look at in the browser and a decision. Work stops at any failed gate.

| Phase | Work | You can see | Gate |
|---|---|---|---|
| **0. Set up** | Section 5 on the ASUS | The app running, and `ollama ps` showing the card in use | Haiku's saved scores match section 7 |
| **1. Test** | Local reader, its tests, the 20-question test | The results screen | The pass marks in section 7 |
| **2. New questions** | 20 new questions from one industry | The same screen with the second set | The second pass mark. Needs your yes to spend about $0.04. |
| **3. Connect** | Add it to `ask` behind the switch, with the stop rule | A company report showing how many questions each reader answered | One company run both ways. Needs your yes; recent runs cost about $0.14 to $0.19 a company. |
| **4. Decide** | Compare the two reports | Both reports | You choose: keep it on, keep it off, or remove it |

If Phase 1 fails on a card with 8 GB, test `qwen3.5:9b-q4_K_M` once. If that fails too, stop. Do not adjust the prompt until these 20 questions pass: that would only fit the test.

### Tests to write first

- Switch off: Haiku gets exactly the same request as today.
- Ollama not running, too slow, or a reply cut short: Haiku answers and the run carries on.
- A prompt that is too long is refused. Confirm this once against the real Ollama too.
- An empty quote, a made-up quote or a figure missing from the quotes is refused.
- The retry includes the exact reason and happens only once.
- "Not found" and parent-only answers go to Haiku.
- The stop rule starts at 8 questions and applies to that company only.
- Local tokens are never counted as Haiku tokens.

## 10. Risks

| Risk | What we do |
|---|---|
| Wrong answers with real quotes | Count them, with a pass mark of at most 1. Test on new questions. |
| Ollama cuts a long prompt without saying | Ask for an error, estimate the length first, compare the count afterwards |
| The model does not fit on the card | Check `ollama ps`. Use 4 passages, or stay with the 4B model. |
| Side-by-side analysts wait in line | 20-second limit on waiting, then Haiku |
| A company runs past its 15-minute limit | The local reader checks the same clock before each question |
| Documents contain hidden instructions | Same marking as today. The local reader has no tools and cannot act. |
| The laptop overheats and slows on long runs | Plug it in, and compare the first and last answer times |
| An Ollama or model update changes the results | Save the Ollama version and the model's id with every result |

**Spending and privacy.** Phases 0 and 1 spend nothing. Later spending needs your yes each time. The local reader sends document text nowhere, but any question passed to Haiku goes to Anthropic, as it does today.

## 11. What is still open

**To find out on the ASUS:** the card and its memory, free disk space, and real speed.

**For you to approve:**

1. Approach A: local first, with Haiku as the backup.
2. The pass marks in section 7.
3. Stopping after Phase 1 if it fails.

## 12. Sources

**Checked for this document, 25 December 2026**

- This project: `knowledge.py`, `team.py`, `steps.py`, `budget.py`, `evals/answers.py`, and the two Haiku scores and passage sizes, which were re-run.
- Model tags and sizes: `ollama.com/library/qwen3.5/tags`
- Request fields, including `truncate` and `shift`: `github.com/ollama/ollama`, `api/types.go` and `docs/api.md`
- Ollama settings: `envconfig/config.go` and `docs/faq.mdx` in the same place

**Reported by the research session, not checked again**

- Speed: about 1,611 tokens a second reading and 35 writing on an RTX 4060, for a larger build (Q8) of the 4B model: `modelfit.io/r/jyyepzew5b`
- Model licence, and the fixed JSON format bug: `github.com/ollama/ollama/issues/14645`
- Cost of the 20 questions on Haiku, about $0.04

**Not tested by anyone here:** no local model has been run on these questions.
