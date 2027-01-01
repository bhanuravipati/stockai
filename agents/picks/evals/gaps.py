"""What the gap check would add to saved reports. Free, no AI: read each by hand. python evals/gaps.py [RUN/SYMBOL ...]"""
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

    from picks_agent import gaps

    load = lambda path: json.loads(path.read_text(encoding="utf-8"))  # noqa: E731
    at, run = Path(folder), load(Path(folder).parent / "input.json")
    name = next(c["name"] for c in run["companies"] if c["symbol"] == at.name)
    answers = [Answer.model_validate(a) for a in load(at / "check.json")["answers"]]
    filled = gaps.fill(answers, SourceRegistry.load(load(at / "sources.json")), name, load(at / "documents" / "pages.json"), run["today"])
    return len(answers), [(a.question_id, a.reason, b.reason[len(a.reason):], a.score, b.score) for a, b in zip(answers, filled) if a != b]


if __name__ == "__main__":
    asked = [str(RUNS / a) for a in sys.argv[1:]] or [str(p.parent) for p in sorted(RUNS.glob("*/*/check.json")) if (p.parent / "documents" / "pages.json").exists() and '"shortened"' in p.read_text(encoding="utf-8")]
    with ProcessPoolExecutor(3) as pool:
        results = list(pool.map(one, asked))
    for folder, (_, added) in zip(asked, results):
        for q, before, more, old, new in added:
            print(f"\n{Path(folder).parent.name[:22]} {Path(folder).name} {q} {old if old == new else f'{old} -> {new}'}\n  SAID  {before}\n  ADDED{more}")
    print(f"\n{len(asked)} reports, {sum(n for n, _ in results)} answers, {sum(len(a) for _, a in results)} filled")
