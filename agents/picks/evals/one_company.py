"""One company over several graded runs: python evals/one_company.py IIFL. Free, no AI. Grades: evals/grades/IIFL-by-run.json."""
import json
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
PRICES = {"claude-haiku-5-5": (0.10, 0.50), "claude-sonnet-5-6": (2.0, 10.0)}  # dollars per million tokens, no cache discount
load = lambda p: json.loads(p.read_text(encoding="utf-8"))  # noqa: E731

symbol = sys.argv[1]
print("| Run | Model | Right | Flawed | Wrong | Blank | Objections right | Documents | Tokens in / out | Cost at list price |\n|---|---|---|---|---|---|---|---|---|---|")
for run, given in load(HERE / "grades" / f"{symbol}-by-run.json")["runs"].items():
    at = HERE.parent / "runs" / run / symbol
    check, steps = load(at / "check.json"), [load(at / f"{s}.json") for s in ("team", "challenge", "check", "write")]
    known = {a["questionId"] for a in check["answers"]} | {o["id"] for o in check["objections"]}
    if stray := (set(given["answers"]) | set(given["objections"])) - known:
        raise SystemExit(f"{run}: graded but not in the report: {stray}")
    n = Counter("blank" if a["score"] is None else given["answers"].get(a["questionId"], ["right"])[0] for a in check["answers"] if a["questionId"] != "crowd_mood")
    good = sum(o["id"] not in given["objections"] for o in check["objections"])
    kinds = len({d["kind"] for d in load(at / "documents.json")["documents"] if d["status"] == "used"})
    tin, tout = (sum(s["usage"][k] for s in steps) for k in ("inputTokens", "outputTokens"))
    model = steps[0]["model"]
    low, high = PRICES[model]
    print(f"| {run[:24]} | {model} | {n['right']} | {n['flawed']} | {n['wrong']} | {n['blank']} | {good}/{len(check['objections'])} | {kinds}/4 | {tin:,} / {tout:,} | ${(tin * low + tout * high) / 1e6:.2f} |")
