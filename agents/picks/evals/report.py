"""The scorecard of a graded research run: python evals/report.py RUN [BASELINE_RUN]. Free, no AI.

Hand grades are in evals/grades/RUN.json. right = true, current and answers the question; flawed = true but old, partly misread,
scored against its own evidence or missing the main point; wrong = false, about another company, or not an answer.
The rest is counted by code from the saved files.
"""
import json
import sys
from collections import Counter
from pathlib import Path

from sentiment_agent.sources import SourceRegistry

from picks_agent import agree, guards
from sentiment_agent.health import _numbers

HERE = Path(__file__).resolve().parent
PRICE_IN, PRICE_OUT = 0.10, 0.50  # dollars per million tokens, Claude Haiku 5.5 under 100K a call


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def share(part: int, whole: int) -> str:
    return f"{part}/{whole} ({100 * part / whole:.0f}%)" if whole else "-"


def measure(run: str, only: set[str] | None = None, asked: set[str] | None = None) -> dict:
    grades, folder = load(HERE / "grades" / f"{run}.json")["companies"], HERE.parent / "runs" / run
    n, reasons, blanks, by_company, scores = Counter(), Counter(), Counter(), {}, {}
    for symbol in sorted(set(grades) & (only or set(grades))):
        at, given = folder / symbol, grades[symbol]
        check, team, found = load(at / "check.json"), load(at / "team.json"), load(at / "documents.json")["documents"]
        registry, mine = SourceRegistry.load(load(at / "sources.json")), Counter()
        known = {a["questionId"] for a in check["answers"]} | {o["id"] for o in check["objections"]}
        if stray := (set(given["answers"]) | set(given["objections"])) - known:
            raise SystemExit(f"{symbol}: graded but not in the report: {stray}")
        for a in check["answers"]:
            q = a["questionId"]
            if asked and q not in asked:  # the question has since been dropped, so it is no fair comparison
                continue
            scores[symbol, q] = a["score"]
            grade, why = given["answers"].get(q, ["right", ""]) if a["score"] is not None else ["blank", ""]
            mine[grade] += 1
            if grade == "blank":
                blanks[q] += 1
                continue
            if why:
                reasons[why] += 1
            n["cited"] += bool(a["sourceIds"]) and all(registry.has(i) for i in a["sourceIds"])
            figures = guards._figures(a["reason"])
            on_page = set().union(*(_numbers(registry.passage(i)) for i in a["sourceIds"]))
            n["figures"] += len(figures)
            n["figures on page"] += len(figures & on_page)
            n["compared"] += agree.SAID in a["reason"]
            n["no link"] += guards.NO_LINK in a["reason"]
        for o in check["objections"]:
            grade, why = given["objections"].get(o["id"], ["right", ""])
            n[f"objection {grade}"] += 1
        n["deleted"] += len(check["removed"])
        n["trimmed"] += len(check.get("trimmed", []))
        n["documents"] += len({d["kind"] for d in found if d["status"] == "used"})
        n["asks"] += len(team["asks"])
        n["asks answered"] += sum(a["result"] in ("answered", "answered in part", "clean") for a in team["asks"])
        for step in ("team", "challenge", "check", "write"):
            usage = load(at / f"{step}.json")["usage"]
            n["in"] += usage["inputTokens"]
            n["out"] += usage["outputTokens"]
        by_company[symbol] = mine
        n.update(mine)
    return {"n": n, "reasons": reasons, "blanks": blanks, "companies": by_company, "scores": scores}


def rows(m: dict) -> list[tuple[str, str]]:
    n, c = m["n"], len(m["companies"])
    asked = n["right"] + n["flawed"] + n["wrong"] + n["blank"]
    said, objections = asked - n["blank"], sum(n[f"objection {g}"] for g in ("right", "flawed", "wrong"))
    return [
        ("Right, of all questions", share(n["right"], asked)),
        ("Right, of those answered", share(n["right"], said)),
        ("Right or flawed, of those answered", share(n["right"] + n["flawed"], said)),
        ("Wrong, of those answered", share(n["wrong"], said)),
        ("Answered (coverage)", share(said, asked)),
        ("Figures found on a cited page", share(n["figures on page"], n["figures"])),
        ("Answers whose sources all exist", share(n["cited"], said)),
        ("Objections right", share(n["objection right"], objections)),
        ("Document kinds found, of 4 each", share(n["documents"], 4 * c)),
        ("Lookups that returned an answer", share(n["asks answered"], n["asks"])),
        ("Claims deleted / trimmed by the checker", f"{n['deleted']} / {n['trimmed']}"),
        ("Notes added by the comparison", str(n["compared"])),
        ("Marks set to 0 for no link", str(n["no link"])),
        ("Tokens a company, in / out", f"{n['in'] // c:,} / {n['out'] // c:,}"),
        ("Cost a company, without briefs", f"${(n['in'] * PRICE_IN + n['out'] * PRICE_OUT) / 1e6 / c:.3f}"),
    ]


def main() -> int:
    run, base = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None
    new = measure(run)
    old = measure(base, set(new["companies"]), {q for _, q in new["scores"]}) if base else None
    print("| Metric | " + ("Before | " if old else "") + "Now |\n|---|---|" + ("---|" if old else ""))
    for i, (name, value) in enumerate(rows(new)):
        print(f"| {name} | " + (f"{rows(old)[i][1]} | " if old else "") + f"{value} |")
    print("\n| Company | right/flawed/wrong/blank" + (" before | now |\n|---|---|---|" if old else " |\n|---|---|"))
    line = lambda c: "/".join(str(c[g]) for g in ("right", "flawed", "wrong", "blank"))  # noqa: E731
    for symbol, counts in new["companies"].items():
        print(f"| {symbol} | " + (f"{line(old['companies'][symbol])} | " if old else "") + f"{line(counts)} |")
    print("\nWhy not right:", dict(new["reasons"].most_common()))
    print("Blank:", dict(new["blanks"].most_common()))
    if old:
        both = [(old["scores"][k], v) for k, v in new["scores"].items() if v is not None and old["scores"].get(k) is not None]
        print(f"Same mark in both runs: {share(sum(a == b for a, b in both), len(both))}; opposite sign: {share(sum(a * b < 0 for a, b in both), len(both))}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
