"""What the checks in picks_agent/consistent.py would change in every saved report. Free, no AI. python evals/replay_consistent.py [RUN]"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from sentiment_agent.contract import Answer  # noqa: E402
from sentiment_agent.sources import SourceRegistry  # noqa: E402

from picks_agent import consistent  # noqa: E402

load = lambda p: json.loads(p.read_text(encoding="utf-8"))  # noqa: E731
seen = changed = reports = 0
for at in sorted((HERE.parent / "runs").glob(f"{sys.argv[1] if len(sys.argv) > 1 else '*'}/*/check.json")):
    if not (before := load(at).get("answers")):
        continue  # a free sample run
    registry = SourceRegistry.load(load(at.with_name("sources.json")))
    reports += 1
    after = consistent.denied([consistent.fix(Answer.model_validate(a), registry).model_dump(by_alias=True) for a in before])
    for a, b in zip(before, after):
        seen += a["score"] is not None
        if a["reason"] != b["reason"]:
            changed += 1
            print(f"{at.parts[-3]} {at.parts[-2]} {a['questionId']}\n  before: {a['reason']}\n  after:  {b['reason']}\n")
print(f"{changed} of {seen} answers changed, in {reports} saved reports")
