"""How good the search alone is. No AI, no network, about a minute. python evals/retriever.py

Two kinds of test:
- labelled: 134 questions with the page and line that answer them, over five files;
- real: the 18 fixed questions of the closing step, over saved runs. Gold is what answers graded right rest on.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path[:0] = [str(ROOT), str(HERE)]
from retrieval import _load_company, _norm  # noqa: E402
from sentiment_agent.health import _numbers  # noqa: E402
from sentiment_agent.sources import SourceRegistry  # noqa: E402

from picks_agent import guards, knowledge  # noqa: E402
from picks_agent.closing import WORDS, evidence  # noqa: E402
from picks_agent.knowledge import Knowledge, shown_to_reader  # noqa: E402

SETS = ("retrieval", "holdout", "breadth", "plainwords", "plainwords2")
DEPTHS = (1, 3, 5, 12, 20, 40)
load = lambda p: json.loads(p.read_text(encoding="utf-8"))  # noqa: E731


def ranking(base: Knowledge, words: list[str], kinds: tuple[str, ...]) -> list:
    """Every passage found, best first, with no limit."""
    shown, knowledge.SHOWN = knowledge.SHOWN, 10**9
    try:
        return base.find(words, kinds)
    finally:
        knowledge.SHOWN = shown


def summary(name: str, ranks: list[int | None], shown: list[bool] | None = None) -> str:
    n = len(ranks)
    found = "  ".join(f"{sum(r is not None and r <= k for r in ranks) / n:4.0%}" for k in DEPTHS)
    mrr = sum(1 / r for r in ranks if r) / n
    return f"{name:22} {n:4}  {found}  {mrr:.2f}  {sum(r is None for r in ranks) / n:5.0%}" + (f"  {sum(shown) / n:5.0%}" if shown else "")


HEAD = f"{'':22} {'n':>4}  " + "  ".join(f"@{k:<3}" for k in DEPTHS) + "  MRR   never  shown"


def labelled(change=lambda q: [*q["words"], q["question"]]) -> dict[str, list]:
    bases, rows = {}, {}
    for name in SETS:
        for q in load(HERE / f"{name}.json"):
            key = (q["symbol"], q.get("folder"), q.get("run"))
            if key not in bases:
                registry, kinds = _load_company(q)
                bases[key] = registry, Knowledge(registry, kinds)
            registry, base = bases[key]
            words, wanted = change(q), tuple(q["kinds"])
            gold = {e["page"] for e in q["expect"]}
            rank = next((n for n, page in enumerate(dict.fromkeys(p.page_id for p in ranking(base, words, wanted)), 1) if page in gold), None)
            seen = shown_to_reader(registry, base.find(words, wanted))
            hit = any(p.page_id == e["page"] and _norm(e["text"]) in _norm(p.text) for p in seen for e in q["expect"])
            rows.setdefault(name, []).append((q, rank, hit))
    return rows


def graded() -> list[tuple[Path, str, dict]]:
    runs = [(r, s, g) for r in ("eval-10-2026-12-23", "eval-5-2026-12-23", "eval-5b-2026-12-23") for s, g in load(HERE / f"grades/{r}.json")["companies"].items()]
    runs += [(r, "IIFL", g) for r, g in load(HERE / "grades/IIFL-by-run.json")["runs"].items()]
    return [(ROOT / "runs" / r / s, s, g) for r, s, g in runs]


def real() -> list[dict]:
    from picks_agent.team import FORUMS, _site

    rows = []
    for at, symbol, grades in graded():
        registry = SourceRegistry.load(load(at / "sources.json"))
        kinds = load(at / "documents" / "pages.json") if (at / "documents" / "pages.json").exists() else {}
        documents = Knowledge(registry, kinds)
        web = Knowledge(registry, {s.id: "web" for s in registry.all() if s.id not in kinds and registry.passage(s.id) and not FORUMS.search(_site(s.url))})
        given = load(at.parent / "input.json")
        company = next(c for c in given["companies"] if c["symbol"] == symbol)
        asked = {q["id"]: q["text"] for q in given["questions"]}
        named = guards._named(company["name"])
        for a in load(at / "check.json")["answers"]:
            q = a["questionId"]
            if q not in WORDS or a["score"] is None or q in grades["answers"]:
                continue
            words = WORDS[q][:5]
            order = [list(dict.fromkeys(p.page_id for p in base.spread(words, asked[q], tuple(dict.fromkeys(base.page_kinds.values())), named, 10**9))) for base in (documents, web)]
            places = {page: n for pages in order for n, page in enumerate(pages, 1)}
            gold = a["sourceIds"]
            seen = evidence(registry, documents, web, words, asked[q], company["name"])
            figures = {f for f in guards._figures(a["reason"]) if f >= 100 or f % 1}
            have = set().union(*(_numbers(p.text) for p in seen)) if seen else set()
            rows.append({
                "q": q, "symbol": symbol, "best": min((places[g] for g in gold if g in places), default=None),
                "any": bool({p.page_id for p in seen} & set(gold)), "all": set(gold) <= {p.page_id for p in seen},
                "figures": len(figures & have) / len(figures) if figures else None, "chars": sum(len(p.text) for p in seen),
            })
    return rows


def show_real(rows: list[dict], title: str) -> None:
    n, withs = len(rows), [r["figures"] for r in rows if r["figures"] is not None]
    print(f"{title:34} n={n}  a right page shown {sum(r['any'] for r in rows) / n:.0%}  all right pages shown {sum(r['all'] for r in rows) / n:.0%}  figures of the answer shown {sum(withs) / len(withs):.0%}  {sum(r['chars'] for r in rows) // n} characters")


if __name__ == "__main__":
    rows = labelled()
    print("LABELLED QUESTIONS: share whose page is among the first k pages\n" + HEAD)
    for name, given in rows.items():
        print(summary(name, [r for _, r, _ in given], [h for *_, h in given]))
    everything = [x for given in rows.values() for x in given]
    print(summary("all", [r for _, r, _ in everything], [h for *_, h in everything]))
    for wording in ("same", "different"):
        part = [x for x in everything if x[0]["wording"] == wording]
        print(summary(f"  {wording} words", [r for _, r, _ in part], [h for *_, h in part]))
    print("\nREAL QUESTIONS of the closing step")
    now = real()
    show_real(now, "all")
    for symbol in dict.fromkeys(r["symbol"] for r in now):
        show_real([r for r in now if r["symbol"] == symbol], f"  {symbol}")
    for q in sorted(WORDS, key=lambda q: sum(r["any"] for r in now if r["q"] == q) / max(1, sum(r["q"] == q for r in now))):
        part = [r for r in now if r["q"] == q]
        if part:
            print(summary(f"  {q}", [r["best"] for r in part], [r["any"] for r in part]))
