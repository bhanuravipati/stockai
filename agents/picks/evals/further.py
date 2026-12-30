"""What the second look would ask the checker again, on saved reports. Free, no AI: read each pair by hand. python evals/further.py [RUN/SYMBOL ...]"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
RUNS = HERE.parent / "runs"


def one(folder: str) -> tuple[int, list]:
    from sentiment_agent.contract import Answer
    from sentiment_agent.sources import SourceRegistry

    from picks_agent import further, guards

    load = lambda name: json.loads((Path(folder) / name).read_text(encoding="utf-8"))  # noqa: E731
    team, check = load("team.json"), load("check.json")
    drafts = [Answer.model_validate(a) for a in team["answers"] if a["questionId"] not in team.get("byCode", [])]
    before = [a.model_copy(update={"reason": guards.set_aside(a.reason)[0]}) if a.score is not None else a for a in drafts]
    kept = {s["id"][2:]: s["keptAs"] for s in [*check.get("shortened", []), *check.get("trimmed", [])]}
    gone = {r["id"][2:] for r in check["removed"]}
    after = {a.question_id: a.model_copy(update={"score": None, "reason": "", "source_ids": []}) if a.question_id in gone else a.model_copy(update={"reason": kept.get(a.question_id, a.reason)}) for a in before}
    registry = SourceRegistry.load(load("sources.json"))
    pairs = further.wanted(before, after, registry)
    text = lambda page: " ".join(registry.passage(page).split())  # noqa: E731
    return sum(len(further.cut(a, after[a.question_id])) for a in before), [(p.question, p.text, page, text(page)) for p, page in pairs]


def near(piece: str, page: str) -> str:
    """The stretch of the page with most of the piece's words."""
    from picks_agent.knowledge import _subject

    at = max(range(0, max(len(page) - 200, 1), 60), key=lambda i: len(_subject(piece) & _subject(page[i : i + 350])))
    return page[at : at + 350]


if __name__ == "__main__":
    asked = [str(RUNS / a) for a in sys.argv[1:]] or [str(p.parent) for p in sorted(RUNS.glob("*/*/check.json")) if (p.parent / "team.json").exists() and (p.parent / "sources.json").exists() and "shortened" in p.read_text(encoding="utf-8")]
    with ProcessPoolExecutor(3) as pool:
        results = list(pool.map(one, asked))
    for folder, (_, pairs) in zip(asked, results):
        for q, piece, page, text in pairs:
            print(f"\n{Path(folder).parent.name[:22]} {Path(folder).name} {q} [{page}]\n  CUT  {piece}\n  PAGE {near(piece, text)}")
    print(f"\n{len(asked)} reports, {sum(n for n, _ in results)} pieces cut, {sum(len({p[:2] for p in pairs}) for _, pairs in results)} with a page that may prove them, {sum(len(p) for _, p in results)} pages to read")
