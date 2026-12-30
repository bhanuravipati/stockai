"""How well the search finds the page that answers a question. No AI, no credit, about 20 seconds.

  python evals/pages.py build     pages_lines.json + pages_asked.json -> pages.json
  python evals/pages.py check     every answer is on the page named for it
  python evals/pages.py           the tuning companies, with every miss
  python evals/pages.py held      the six held-back companies: totals only, so nobody tunes on them
  python evals/pages.py fresh     five companies asked after the first changes and before the glossary was widened: totals only
  python evals/pages.py all       everything, saved to pages_result.json

The search gets the question alone, in everyday words. A page counts as right when it is the page the question was
written from, another page of the same company's documents that prints the same figure about the same thing ("also",
found by code), or one that was read and gives the same answer in other words ("alsoRead", from pages_also.json)."""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
import os

sys.path[:0] = [*filter(None, [os.environ.get("SEARCH_FROM")]), str(ROOT)]  # SEARCH_FROM: a folder with an older picks_agent, to compare
from sentiment_agent.sources import SourceRegistry  # noqa: E402

from evals.pages_draw import FRESH, HELD  # noqa: E402
from picks_agent.knowledge import Knowledge, _roots, shown_to_reader  # noqa: E402

PART = {**{f.split("/")[1]: "held" for f in HELD}, **{f.split("/")[1]: "fresh" for f in FRESH}}
FIRST = (1, 3, 5, 12)
_FIGURE = re.compile(r"\d[\d,]*(?:\.\d+)?")


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def flat(text: str) -> str:
    return re.sub(r"\s+", " ", text)


def company(folder: str):
    at = ROOT / folder
    return SourceRegistry.load(read(at / "sources.json")), read(at / "documents" / "pages.json")


def telling(line: str) -> set[str]:
    """Figures long enough to belong to one fact: 45,507.66, not 14 or 2026."""
    return {f.replace(",", "") for f in _FIGURE.findall(line) if len(re.sub(r"\D", "", f)) >= 4 and not re.fullmatch(r"(?:19|20)\d\d", f)}


def whose(text: str) -> str:
    alone, group = len(re.findall("standalone", text, re.I)), len(re.findall("consolidated", text, re.I))
    return "the company on its own" if alone > group else "the group" if group > alone else "the company"


def build() -> list[dict]:
    asked, read_too, rows, open_companies = read(HERE / "pages_asked.json"), read(HERE / "pages_also.json"), [], {}
    for x in read(HERE / "pages_lines.json"):
        if x["id"] not in asked:
            continue
        if x["folder"] not in open_companies:
            open_companies[x["folder"]] = company(x["folder"])
        registry, kinds = open_companies[x["folder"]]
        figures, about = telling(x["text"]), _roots(x["text"])
        also = [p for p in kinds if p != x["page"] and registry.has(p) and figures
                and figures & telling(registry.passage(p)) and any(figures & telling(s) and len(_roots(s) & about) >= 3 for s in re.split(r"\n|(?<=\.)\s", registry.passage(p)))]
        rows.append({
            "id": x["id"], "symbol": x["id"].split("-")[0], "folder": x["folder"], "kind": x["kind"], "split": PART.get(x["id"].split("-")[0], "tune"),
            "question": asked[x["id"]].replace("{who}", whose(registry.passage(x["page"]))), "page": x["page"], "line": x["text"], "also": also, "alsoRead": read_too.get(x["id"], {}),
        })
    return rows


def wrong_key(rows: list[dict]) -> list[str]:
    """Answers that are not on the page named for them."""
    bad, known = [], {}
    for q in rows:
        if q["folder"] not in known:
            known[q["folder"]] = company(q["folder"])[0]
        registry = known[q["folder"]]
        for page, line in {q["page"]: q["line"], **q["alsoRead"]}.items():
            if flat(line) not in flat(registry.passage(page)) and flat(line) not in flat("\n".join(x for x in registry.passage(page).split("\n") if " | " not in x)):
                bad.append(f'{q["id"]}: not on {page}: {line[:80]}')
    return bad


def judge(rows: list[dict]) -> list[dict]:
    """Where the first right page comes for each question, and whether the reader is shown it."""
    known, out = {}, []
    for q in rows:
        if q["folder"] not in known:
            registry, kinds = company(q["folder"])
            known[q["folder"]] = registry, Knowledge(registry, kinds), kinds
        registry, base, kinds = known[q["folder"]]
        right = {q["page"], *q["also"], *q["alsoRead"]}
        found = base.find([q["question"]], tuple(dict.fromkeys(kinds.values())))
        pages = list(dict.fromkeys(p.page_id for p in found))
        shown = shown_to_reader(registry, found)
        rank = next((n for n, p in enumerate(pages, 1) if p in right), None)
        figures = telling(q["line"])
        seen = [p.text for p in shown if p.page_id in (q["page"], *q["also"])]
        read_too = any(flat(line) in flat(p.text) for page, line in q["alsoRead"].items() for p in shown if p.page_id == page)
        out.append({**q, "rank": rank, "shown": read_too or any((figures & telling(t)) if figures else flat(q["line"])[:60] in flat(t) for t in seen), "got": pages[:5]})
    return out


def total(rows: list[dict]) -> dict:
    n = len(rows)
    return {"questions": n, **{f"first {k}": round(100 * sum(bool(r["rank"]) and r["rank"] <= k for r in rows) / n) for k in FIRST},
            "shown": round(100 * sum(r["shown"] for r in rows) / n), "mrr": round(sum(1 / r["rank"] for r in rows if r["rank"]) / n, 2)}


def by(rows: list[dict], key: str) -> dict:
    groups = defaultdict(list)
    for r in rows:
        groups[r[key]].append(r)
    return {k: total(v) for k, v in groups.items()}


def main(what: str) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    if what == "build":
        rows = build()
        (HERE / "pages.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
        print(len(rows), "questions,", sum(bool(r["also"]) for r in rows), "with other right pages")
        return
    if what == "check":
        bad = wrong_key(read(HERE / "pages.json"))
        print("\n".join(bad) or "every answer is on its page")
        sys.exit(bool(bad))
    rows = [r for r in read(HERE / "pages.json") if what == "all" or r["split"] == what]
    done = judge(rows)
    for split, part in by(done, "split").items():
        print(split, part)
    if what == "tune":
        for key in ("symbol", "kind"):
            for name, part in by(done, key).items():
                print(f"  {name}", part)
        for r in done:
            if not r["shown"]:
                print(f'MISS {r["id"]} rank {r["rank"]} | {r["question"][:95]} | {r["line"][:95]}')
    if what == "all":
        result = {"splits": by(done, "split"), "all": total(done), "companies": by(done, "symbol"), "kinds": by(done, "kind"),
                  "questions": [{k: r[k] for k in ("id", "rank", "shown", "got")} for r in done]}
        (HERE / os.environ.get("RESULT", "pages_result.json")).write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "tune")
