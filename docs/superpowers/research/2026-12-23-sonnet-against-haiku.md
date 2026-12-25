# Sonnet 5.6 against Haiku 5.5 on IIFL Finance, 2026-12-23

One Sonnet run (every AI step but the industry and economy briefs, which were saved Haiku ones), at the user's request. Compared with six saved Haiku runs of the same company, on the same 18 questions. 6 minutes, 947,564 tokens in and 72,863 out: $2.62 at list price, about $2.09 with the cache discount.

Rebuild the table free, from `agents/picks`: `PYTHONUTF8=1 .venv/Scripts/python evals/one_company.py IIFL`. Grades: `evals/grades/IIFL-by-run.json`.

| Run | Right | Flawed | Wrong | Blank | Objections right |
|---|---|---|---|---|---|
| Haiku 1 to 6 | 12, 11, 10, 16, 15, 8 | 4, 4, 4, 1, 3, 7 | 0 | 2, 3, 4, 1, 0, 3 | 14 of 22 |
| Sonnet | 17 | 1 | 0 | 0 | 3 of 3 |

**Limits.** One Sonnet run. The code changed between the runs, and the Sonnet run alone has the repairs of 23 December, so the model is not the only difference. Claude graded all of them and knew which was which; the Haiku grades were saved first.

**Better:** the tax notice is in the news, record and objections; the two other tax demands (Rs 475.56 and 963.39 crore) are in the record; industry questions are answered with industry figures; lending outflow is explained and not marked as good or bad.

**Still weak:** `governance` says no tax demand was received, as the annual report did, though one came in May 2026; the comparison step added the correction beside it. `current_driver` gives the capital raise as it stood when announced, though a page read says shareholders approved it on 4 December. The Haiku runs give that same older status, so it was not counted against either. The call transcript and presentation could not be downloaded.

**Setup:** Sonnet 5.6 refuses forced tool calls, and the library caps unknown models at 4,096 output tokens. `picks_agent/models.py` handles both. The app stays on Haiku.
