"""A hundred questions with the answers written down before any run, to tell a real improvement from luck.

70 are for tuning. 30 are held back, on six companies none of the 70 touch: look at those only to confirm a change.
At 80% right, 100 questions put the true figure between about 71% and 87%.

Only the answer's own sentences are graded, never its quotes: a table quoted beside a wrong answer must not make it right.
Money is compared in rupees crore whatever unit the answer uses. `must` needs one of each group:
  {"cr": 27610.11} money   {"pct": 16.6} a percentage   {"n": 90.5} any other number   "text" a pattern
`trap` is a figure that is wrong unless the answer says what it is, such as the parent's alone given for the group.
`none` means the documents do not say, so silence is right. `silentOk` means silence is as good as the answer.

Run from `agents/picks`:
  .venv/Scripts/python evals/hundred.py check               free: every answer is on the page named for it
  .venv/Scripts/python evals/hundred.py search [held]       free: whether that page reaches the reader
  .venv/Scripts/python evals/hundred.py NAME [held]         free: grades evals/recorded/NAME.json (NAME-held.json)
  .venv/Scripts/python evals/hundred.py BEFORE AFTER [held] free: what a change fixed and what it broke
  .venv/Scripts/python evals/hundred.py --live NAME [held]  SPENDS AI CREDIT: about $0.17 for the 70, $0.08 for the 30 (estimates)
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]
import answers  # noqa: E402

TOKENS = {"tune": 1_600_000, "held": 700_000}  # a live run stops here
_UNITS = {"lakh crore": 1e5, "crore": 1, "cr": 1, "lakh": 0.01, "lac": 0.01, "million": 0.1, "mn": 0.1, "mio": 0.1, "billion": 100, "bn": 100}
_NUMBER = re.compile(r"(?<!\d)(?<!\d[.,])(\d[\d,]*(?:\.\d+)?)\s*(?:INR\s+)?(%|per ?cent|percent|lakhs? crores?|crores?|cr\b|lakhs?|lacs?|million|mn\b|mio\b|billion|bn\b)?", re.I)
CLOSE = 0.003  # "about 27,600 crore" for 27,610


def questions(split: str | None = None) -> list[dict]:
    made = json.loads((HERE / "hundred.json").read_text(encoding="utf-8"))
    return [q for q in made if split in (None, q["split"])]


def numbers(text: str) -> list[tuple[float, float, str]]:
    """Each number as (value, half of its last digit, unit)."""
    out = []
    for m in _NUMBER.finditer(text):
        raw = m[1].rstrip(",").replace(",", "")
        unit = re.sub(r"s\b", "", (m[2] or "").lower())
        unit = "%" if unit in ("%", "percent", "per cent") else unit
        out.append((float(raw), 0.5 * 10 ** -len(raw.partition(".")[2]), unit))
    return out


def has(want, text: str) -> bool:
    if isinstance(want, str):
        return bool(re.search(want, text, re.I | re.S))
    kind, value = next((k, abs(want[k])) for k in ("cr", "pct", "n") if k in want)
    for found, half, unit in numbers(text):
        # A figure with no unit beside it may be in any the filings use.
        scales = [1] if kind != "cr" else [_UNITS[unit]] if unit in _UNITS else [1, 0.01, 0.1] if not unit else []
        if (kind == "pct") != (unit == "%"):
            continue
        # Below half a digit, not at it: "16%" is not also 15.5%.
        if any(abs(found * s - value) < max(half * s, CLOSE * value if kind == "cr" else 0) - 1e-9 for s in scales):
            return True
    return False


def sentences(text: str) -> str:
    """The answer without its quotes."""
    return answers._QUOTE.sub("", re.sub(r"</?untrusted[^>]*>", "", text)).strip()


def grade(q: dict, text: str, pages: list[str], registry) -> dict:
    said = sentences(text)
    quoted = answers._QUOTE.findall(re.sub(r"</?untrusted[^>]*>", "", text).strip())
    groups = [any(has(w, said) for w in group) for group in q["must"]]
    trapped = any(has(t, said) and not re.search(t["unless"], said, re.I) for t in q.get("trap", []))
    if not quoted:
        verdict = "right" if q.get("none") or q.get("silentOk") else "silent"
    elif q.get("none") or trapped:
        verdict = "wrong"
    else:
        verdict = "right" if all(groups) else "partly" if any(groups) else "wrong"
    return {
        "verdict": verdict,
        "grounded": all(registry.has(i) and answers._plain(t[:390]).strip() in answers._plain(registry.passage(i)) for i, t in quoted),
        "retrieval": bool(q.get("none")) or bool(set(pages) & set(q["pages"])),
    }


def check() -> list[str]:
    """What is wrong with the questions themselves."""
    bad, loaded, made = [], {}, questions()
    split = {s: {q["folder"] for q in made if q["split"] == s} for s in ("tune", "held")}
    if split["tune"] & split["held"]:
        bad.append("a company is in both halves")
    if len({q["id"] for q in made}) != len(made):
        bad.append("two questions share a name")
    for q in made:
        registry, kinds = loaded.setdefault(q["folder"], answers.load(q["folder"]))
        if not set(q["kinds"]) <= set(kinds.values()):
            bad.append(f"{q['id']}: a kind of document it does not have")
        # The group's figure can hide in the tolerance around the parent's.
        for t in q.get("trap", []):
            if any(has(w, f"{t['cr']} crore") for g in q["must"] for w in g if not isinstance(w, str)):
                bad.append(f"{q['id']}: the trap is too close to the answer")
        if not q.get("none"):
            page = " ".join(registry.passage(i) for i in q["pages"])
            bad += [f"{q['id']}: {g} is not on {q['pages']}" for g in q["must"] if not any(on_page(w, page) for w in g)]
    return bad


def on_page(want, page: str) -> bool:
    return has(want, page) or (isinstance(want, dict) and has({"n": next(iter(want.values()))}, page.replace("%", " ")))


def rows(name: str, split: str) -> list[dict]:
    recorded = {r["id"]: r for r in json.loads((HERE / "recorded" / f"{file(name, split)}.json").read_text(encoding="utf-8"))}
    loaded, out = {}, []
    for q in questions(split):
        registry, kinds = loaded.setdefault(q["folder"], answers.load(q["folder"]))
        r = recorded.get(q["id"]) or {"text": "", "pages": [], "result": "not asked"}
        if r["result"].startswith(("crashed", "not asked")):  # a failed call says nothing about the pipeline
            out.append({"id": q["id"], "about": q["about"], "verdict": "no run", "grounded": True, "retrieval": False})
            continue
        code = answers.by_code(q, registry, kinds)
        pages = r["pages"] if code is None else [i for i, _ in answers._QUOTE.findall(code)]
        out.append({"id": q["id"], "about": q["about"], **grade(q, code or r["text"], pages, registry)})
    return out


def file(name: str, split: str) -> str:
    return f"{name}-held" if split == "held" else name


def likely(right: int, of: int) -> tuple[float, float]:
    """Where the true share lies, 19 times in 20 (Wilson)."""
    if not of:
        return 0.0, 1.0
    p, z = right / of, 1.96
    mid, wide = p + z * z / (2 * of), z * (p * (1 - p) / of + z * z / (4 * of * of)) ** 0.5
    return (mid - wide) / (1 + z * z / of), (mid + wide) / (1 + z * z / of)


def report(name: str, split: str) -> None:
    done = rows(name, split)
    asked = [r for r in done if r["verdict"] != "no run"]
    count = Counter(r["verdict"] for r in done)
    low, high = likely(count["right"], len(asked))
    print(f"{name} {split}: {count['right']} of {len(asked)} right ({count['right'] / max(1, len(asked)):.0%}, likely {low:.0%} to {high:.0%})  {dict(count)}")
    print(f"  quotes on their page {sum(r['grounded'] for r in asked)}, right page read {sum(r['retrieval'] for r in asked)}")
    for about in dict.fromkeys(r["about"] for r in asked):
        these = [r for r in asked if r["about"] == about]
        print(f"  {about:10} {sum(r['verdict'] == 'right' for r in these)}/{len(these)}")
    if split == "tune":  # reading the held ones would turn them into tuning questions
        for r in done:
            if r["verdict"] != "right":
                print(f"    {r['id']}: {r['verdict']}{'' if r['retrieval'] else ' (page not read)'}")


def chance(fixed: int, broke: int) -> float:
    """How often luck alone would split the changed answers at least this unevenly (sign test)."""
    from math import comb

    n = fixed + broke
    return min(1.0, 2 * sum(comb(n, k) for k in range(max(fixed, broke), n + 1)) / 2**n) if n else 1.0


def compare(before: str, after: str, split: str) -> None:
    was, now = ({r["id"]: r["verdict"] for r in rows(n, split)} for n in (before, after))
    both = [i for i in was if "no run" not in (was[i], now[i])]
    fixed = [i for i in both if was[i] != "right" == now[i]]
    broke = [i for i in both if was[i] == "right" != now[i]]
    print(f"{split}: fixed {len(fixed)}, broke {len(broke)} of {len(both)}; luck alone would do this {chance(len(fixed), len(broke)):.0%} of the time")
    print(f"  wrong answers {sum(was[i] == 'wrong' for i in both)} -> {sum(now[i] == 'wrong' for i in both)}")
    if split == "tune":
        print("  fixed:", ", ".join(fixed) or "-", "\n  broke:", ", ".join(broke) or "-")


def search(split: str) -> None:
    from picks_agent.knowledge import Knowledge, shown_to_reader

    bases, seen, asked = {}, 0, [q for q in questions(split) if not q.get("none")]
    for q in asked:
        if q["folder"] not in bases:
            registry, kinds = answers.load(q["folder"])
            bases[q["folder"]] = registry, Knowledge(registry, kinds)
        registry, base = bases[q["folder"]]
        shown = shown_to_reader(registry, base.find([*q["words"], q["question"]], tuple(q["kinds"])))
        text = " ".join(p.text for p in shown if p.page_id in q["pages"])
        found = all(any(on_page(w, text) for w in g) for g in q["must"])
        seen += found
        if not found and split == "tune":
            print("  not shown:", q["id"])
    print(f"{split}: every part of the answer shown for {seen} of {len(asked)}")


def main(args: list[str]) -> int:
    split = "held" if "held" in args else "tune"
    args = [a for a in args if a != "held"]
    if args == ["check"]:
        bad = check()
        print("\n".join(bad) or f"{len(questions())} questions, every answer on its page")
        return bool(bad)
    if args == ["search"]:
        search(split)
    elif args[:1] == ["--live"] and len(args) == 2:
        answers.questions, answers.LIVE_TOKENS = lambda: questions(split), TOKENS[split]
        answers.live(file(args[1], split))
        report(args[1], split)
    elif len(args) == 1 and not args[0].startswith("-"):
        report(args[0], split)
    elif len(args) == 2 and not args[0].startswith("-"):
        compare(*args, split)
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
