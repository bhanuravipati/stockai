"""What the checks in picks_agent/consistent.py, and the last three in overlooked.py, would change in every saved report. Free, no AI. python evals/replay_consistent.py [RUN]"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from sentiment_agent.contract import Answer  # noqa: E402
from sentiment_agent.sources import SourceRegistry  # noqa: E402

from picks_agent import consistent, overlooked  # noqa: E402

load = lambda p: json.loads(p.read_text(encoding="utf-8"))  # noqa: E731
seen = changed = reports = 0
for at in sorted((HERE.parent / "runs").glob(f"{sys.argv[1] if len(sys.argv) > 1 else '*'}/*/check.json")):
    if not (before := load(at).get("answers")):
        continue  # a free sample run
    registry = SourceRegistry.load(load(at.with_name("sources.json")))
    reports += 1
    folder = at.parents[1] / "input.json"
    name = next(c["name"] for c in load(folder)["companies"] if c["symbol"] == at.parts[-2])

    def again(a: dict) -> dict:
        fixed = consistent.fix(Answer.model_validate(a), registry)
        for seen_on, words in ((overlooked.own_growth, "ORGANIC"), (overlooked.bought_growth, "BOUGHT"), (overlooked.given_after_all, "GIVEN")):
            if found := seen_on(fixed, registry, name):
                fixed = fixed.model_copy(update={"reason": f'{fixed.reason} [{words}: "{found.line}" {registry.title(found.page) if hasattr(registry, "title") else found.page}]'})
        return fixed.model_dump(by_alias=True)

    after = consistent.denied([again(a) for a in before])
    for a, b in zip(before, after):
        seen += a["score"] is not None
        if a["reason"] != b["reason"]:
            changed += 1
            print(f"{at.parts[-3]} {at.parts[-2]} {a['questionId']}\n  before: {a['reason']}\n  after:  {b['reason']}\n")
print(f"{changed} of {seen} answers changed, in {reports} saved reports")
