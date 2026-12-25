"""Where graded answers fail: was the evidence missing from the run, or there and not used? Free, no AI. python evals/why.py"""
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from sentiment_agent.health import _numbers  # noqa: E402

from picks_agent import guards  # noqa: E402

load = lambda p: json.loads(p.read_text(encoding="utf-8"))  # noqa: E731
runs = [(r, s, g) for r in ("eval-10-2026-12-23", "eval-5-2026-12-23", "eval-5b-2026-12-23") for s, g in load(HERE / f"grades/{r}.json")["companies"].items()]
runs += [(r, "IIFL", g) for r, g in load(HERE / "grades/IIFL-by-run.json")["runs"].items() if "sonnet" not in r]
answers, pools, docs = defaultdict(list), {}, {}
for run, symbol, grades in runs:
    at = HERE.parent / "runs" / run / symbol
    if run == "eval-5b-2026-12-23" and symbol == "KARURVYSYA":
        continue  # the search outage: 17 of 18 blank
    source = load(at / "sources.json")
    pools[run, symbol] = {n for t in source["passages"].values() for n in _numbers(t)}
    docs[run, symbol] = len({d["kind"] for d in load(at / "documents.json")["documents"] if d["status"] == "used"} & {"annual_report", "transcript", "presentation"})
    for a in load(at / "check.json")["answers"]:
        if a["questionId"] != "crowd_mood":
            grade = "blank" if a["score"] is None else grades["answers"].get(a["questionId"], ["right"])[0]
            answers[symbol, a["questionId"]].append((run, grade, {f for f in guards._figures(a["reason"]) if f >= 100 or f % 1}))
where, by_question, by_docs = Counter(), defaultdict(Counter), defaultdict(Counter)
for (symbol, question), given in answers.items():
    good = [figures for _, grade, figures in given if grade == "right" and figures]
    for run, grade, _ in given:
        by_docs[docs[run, symbol]][grade] += 1
        if grade == "right":
            continue
        if not good:
            kind = "no right answer with figures to compare"
        else:  # the best covered right answer of another run: how many of its figures did this run have on some page?
            share = max(len(f & pools[run, symbol]) / len(f) for f in good)
            kind = "had the evidence" if share >= 0.99 else "had part of it" if share >= 0.5 else "evidence missing"
        where[grade, kind] += 1
        by_question[question][kind] += 1
print("Failures:", sum(where.values()))
for key, n in where.most_common():
    print(f"  {key[0]:7} {key[1]:42} {n}")
print("Right share by number of main documents found (annual report, call, presentation):")
for n, c in sorted(by_docs.items()):
    print(f"  {n}: {c['right'] / c.total():.0%} right, {c['blank'] / c.total():.0%} blank, of {c.total()}")
print("By question:")
for q, c in sorted(by_question.items(), key=lambda x: -x[1].total()):
    print(f"  {q:20} {dict(c)}")
