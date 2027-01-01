"""One company over several graded runs: python evals/one_company.py IIFL. Free, no AI. Grades: evals/grades/IIFL-by-run.json."""
import json
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
# Dollars per million tokens: read, written, read from the cache, written to the cache.
PRICES = {"claude-haiku-5-5": (0.10, 0.50, 0.01, 0.125), "claude-sonnet-5-6": (2.0, 10.0, 0.10, 2.50)}
load = lambda p: json.loads(p.read_text(encoding="utf-8"))  # noqa: E731



def cost(step: dict) -> float:
    """Each model at its own price. A step saved before models were kept apart is priced without the cache."""
    used = step.get("usageByModel") or {step["model"]: {"input_tokens": step["usage"]["inputTokens"], "output_tokens": step["usage"]["outputTokens"]}}
    total = 0.0
    for model, u in used.items():
        fresh, written, cached, caching = PRICES[model]
        d = u.get("input_token_details") or {}
        hit, made = d.get("cache_read") or 0, (d.get("cache_creation") or 0) + (d.get("ephemeral_5m_input_tokens") or 0)
        total += (u["input_tokens"] - hit - made) * fresh + hit * cached + made * caching + u["output_tokens"] * written
    return total / 1e6


symbol = sys.argv[1]
print("| Run | Model | Right | Flawed | Wrong | Blank | Objections right | Documents | Tokens in / out | Cost |\n|---|---|---|---|---|---|---|---|---|---|")
for run, given in load(HERE / "grades" / f"{symbol}-by-run.json")["runs"].items():
    at = HERE.parent / "runs" / run / symbol
    check, steps = load(at / "check.json"), [load(at / f"{s}.json") for s in ("team", "challenge", "check", "write", "value") if (at / f"{s}.json").exists()]
    known = {a["questionId"] for a in check["answers"]} | {o["id"] for o in check["objections"]}
    if stray := (set(given["answers"]) | set(given["objections"])) - known:
        raise SystemExit(f"{run}: graded but not in the report: {stray}")
    n = Counter("blank" if a["score"] is None else given["answers"].get(a["questionId"], ["right"])[0] for a in check["answers"] if a["questionId"] != "crowd_mood")
    good = sum(o["id"] not in given["objections"] for o in check["objections"])
    kinds = len({d["kind"] for d in load(at / "documents.json")["documents"] if d["status"] == "used"})
    tin, tout = (sum(s["usage"][k] for s in steps) for k in ("inputTokens", "outputTokens"))
    model = " + ".join(sorted({m.removeprefix("claude-") for s in steps for m in s.get("usageByModel") or [s["model"]] if m != "unknown"}))
    print(f"| {run[:27]} | {model} | {n['right']} | {n['flawed']} | {n['wrong']} | {n['blank']} | {good}/{len(check['objections'])} | {kinds}/4 | {tin:,} / {tout:,} | ${sum(map(cost, steps)):.2f} |")
