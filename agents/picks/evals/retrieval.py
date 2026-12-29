"""Free retrieval benchmark for `picks_agent.knowledge.Knowledge`.

Run from `agents/picks`: `.venv/Scripts/python evals/retrieval.py [holdout.json]`
Never calls any AI model or the network.
"""
import json
import re
import sys
import time
from collections import defaultdict
from pathlib import Path

from sentiment_agent.sources import SourceRegistry

ROOT = Path(__file__).resolve().parents[1]
RUN_DIR = ROOT / "runs" / "e8a524e4-f76b-4f34-b371-c92efbe743d0"
# retrieval.json was used to improve the search; holdout.json never was, so only it says how good the search is.
QUESTIONS_PATH = Path(__file__).resolve().parent / next((a for a in sys.argv[1:] if a.endswith(".json")), "retrieval.json")


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _load_company(q: dict) -> tuple[SourceRegistry, dict[str, str]]:
    folder = ROOT / (q.get("folder") or f"runs/{q.get('run', RUN_DIR.name)}/{q['symbol']}")
    registry = SourceRegistry.load(json.loads((folder / "sources.json").read_text(encoding="utf-8")))
    page_kinds = json.loads((ROOT / q["pages"] if q.get("pages") else folder / "documents" / "pages.json").read_text(encoding="utf-8"))
    return registry, page_kinds


def hits(name: str) -> tuple[int, int]:
    """Found and asked, for the regression tests."""
    from picks_agent.knowledge import Knowledge, shown_to_reader

    questions, bases, found = json.loads((Path(__file__).resolve().parent / f"{name}.json").read_text(encoding="utf-8")), {}, 0
    for q in questions:
        if q["symbol"] not in bases:
            registry, kinds = _load_company(q)
            bases[q["symbol"]] = (registry, Knowledge(registry, kinds))
        registry, base = bases[q["symbol"]]
        shown = shown_to_reader(registry, base.find([*q["words"], q["question"]], tuple(q["kinds"])))
        found += any(p.page_id == e["page"] and _norm(e["text"]) in _norm(p.text) for p in shown for e in q["expect"])
    return found, len(questions)


def main() -> int:
    started = time.monotonic()
    if not RUN_DIR.is_dir():
        print(f"Skipping retrieval eval: run folder not found at {RUN_DIR}")
        return 0

    questions = json.loads(QUESTIONS_PATH.read_text(encoding="utf-8"))
    first = {q["symbol"]: q for q in reversed(questions)}
    symbols = sorted(first)
    loaded = {sym: _load_company(first[sym]) for sym in symbols}

    # Verify every expected quote genuinely exists on its page before running retrieval.
    bad: list[str] = []
    for idx, q in enumerate(questions, 1):
        registry, _ = loaded[q["symbol"]]
        for exp in q["expect"]:
            page = exp["page"]
            if not registry.has(page):
                bad.append(f"Q{idx} ({q['symbol']}): page {page} does not exist in sources.json")
                continue
            if _norm(exp["text"]) not in _norm(registry.passage(page)):
                bad.append(f"Q{idx} ({q['symbol']}): text not found on {page}: {exp['text']!r}")
    if bad:
        print("INVALID EXPECTED QUOTES:", file=sys.stderr)
        for line in bad:
            print(f"  - {line}", file=sys.stderr)
        return 1

    from picks_agent.knowledge import Knowledge, shown_to_reader

    by_wording: dict[str, list[bool]] = defaultdict(list)
    by_company: dict[str, list[bool]] = defaultdict(list)
    sizes: list[int] = []
    misses: list[tuple[int, dict, list[str]]] = []

    bases = {sym: Knowledge(*loaded[sym]) for sym in symbols}
    for idx, q in enumerate(questions, 1):
        # As ask_documents searches: the analyst's phrases, then the question itself.
        found = shown_to_reader(loaded[q["symbol"]][0], bases[q["symbol"]].find([*q["words"], q["question"]], tuple(q["kinds"])))
        sizes.append(sum(len(p.text) for p in found))
        hit = any(
            passage.page_id == exp["page"] and _norm(exp["text"]) in _norm(passage.text)
            for passage in found
            for exp in q["expect"]
        )
        by_wording[q["wording"]].append(hit)
        by_company[q["symbol"]].append(hit)
        if not hit:
            misses.append((idx, q, [p.page_id for p in found]))

    total_hits = sum(sum(v) for v in by_company.values())
    print(f"Retrieval eval: {total_hits}/{len(questions)} hits ({time.monotonic() - started:.2f}s), {sum(sizes) // len(sizes)} characters a question")
    print("By wording:")
    for wording in ("same", "different"):
        vals = by_wording.get(wording, [])
        print(f"  {wording:10s}: {sum(vals)}/{len(vals)}")
    print("By company:")
    for sym in symbols:
        vals = by_company.get(sym, [])
        print(f"  {sym:10s}: {sum(vals)}/{len(vals)}")

    if misses:
        print("\nMisses:")
        for idx, q, got in misses:
            expected_pages = [e["page"] for e in q["expect"]]
            print(
                f"  Q{idx} [{q['symbol']}, {q['wording']}] {q['question']}\n"
                f"    words: {q['words']}\n"
                f"    expected: {expected_pages}\n"
                f"    returned: {got}"
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
