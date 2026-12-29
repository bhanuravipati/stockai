"""`python -m picks_agent`: RunInput JSON on stdin, progress on stderr, each company's state on stdout.

This uses free sample steps. `python -m picks_agent research` does the real research and SPENDS AI CREDIT.
`python -m picks_agent ask` answers a person's question from a finished run's documents, and spends some too.
"""
import json
import os
import sys
import time
from pathlib import Path
from threading import Lock

from .company import CANNED_STEPS, STEPS, write_json
from .contract import RunInput
from .graph import run

RUNS = Path(__file__).resolve().parents[1] / "runs"


def report(line: dict) -> None:
    """One line on stderr per change; the web app reads these."""
    print("PROGRESS " + json.dumps(line), file=sys.stderr, flush=True)


def sample_steps(delay: float):
    """Sample steps finish at once; PICKS_SAMPLE_DELAY makes each take that many seconds, so progress can be seen."""
    if not delay:
        return CANNED_STEPS

    def slowed(step):
        return lambda context: (time.sleep(delay), step(context))[1]

    return {name: slowed(step) for name, step in CANNED_STEPS.items()}


def real_run(run_input: RunInput, root: Path) -> list[dict]:
    from dotenv import load_dotenv
    from sentiment_agent.search_backends import DuckDuckGoBackend

    from .activity import about
    from .briefs import get_brief
    from .budget import DEFAULT_MAX_INPUT_TOKENS, Budget, tokens
    from .documents import CACHE, uploads_folder, user_folder
    from .models import make_model
    from .steps import Research

    load_dotenv()
    setting = lambda *names: next((v for n in names if (v := os.environ.get(n, "").strip())), "")  # noqa: E731
    if not (name := setting("PICKS_MODEL", "SENTIMENT_MODEL")):
        raise RuntimeError("no model is set. Set PICKS_MODEL (or SENTIMENT_MODEL) in .env")
    model = make_model(name)
    lead = make_model(setting("PICKS_LEAD_MODEL") or name)
    reader = make_model(setting("PICKS_READER_MODEL") or name)
    earlier = [json.loads(p.read_text(encoding="utf-8")) for p in (root / run_input.run_id).glob("*/*.json") if p.stem in STEPS]
    spent_file = root / run_input.run_id / "briefs-spent.json"
    before = json.loads(spent_file.read_text(encoding="utf-8"))["inputTokens"] if spent_file.exists() else 0
    spent = before + sum(step.get("usage", {}).get("inputTokens", 0) for step in earlier)
    budget = Budget(int(setting("PICKS_MAX_INPUT_TOKENS") or DEFAULT_MAX_INPUT_TOKENS), spent)
    web = DuckDuckGoBackend()
    saving = Lock()  # briefs finish side by side, and the total must never go backwards

    def brief(topic, today):
        # At the limit this gives no brief; each company then stops by itself and says why.
        with about(None, "briefs", report):
            made = get_brief(topic, today, model, web, callbacks=budget.callbacks())
        with saving:
            write_json(spent_file, {"inputTokens": before + tokens(budget.usage)[0]})
        return made

    research = Research(model, lead, web, budget, cache=CACHE, user_docs=user_folder(), uploads=uploads_folder(), reader_model=reader)
    finished = run(run_input, root, steps=research.steps(), progress=report, brief=brief)
    print("Tokens this time: %d in, %d out." % tokens(budget.usage), file=sys.stderr)
    return finished


def main() -> int:
    if sys.argv[1:2] == ["documents"]:
        from .documents import main as documents

        return documents(sys.argv[2:])
    if sys.argv[1:2] == ["brief"]:
        from .briefs import main as brief

        return brief(sys.argv[2:])
    try:
        raw = sys.stdin.buffer.read().decode("utf-8")
        root = Path(os.environ.get("PICKS_RUNS_DIR") or RUNS)
        if sys.argv[1:2] == ["ask"]:
            from .chat import main as chat

            sys.stdout.buffer.write(json.dumps(chat(raw, root)).encode("utf-8"))
            return 0
        run_input = RunInput.model_validate_json(raw)
        if sys.argv[1:2] == ["research"]:
            finished = real_run(run_input, root)
        else:
            steps = sample_steps(float(os.environ.get("PICKS_SAMPLE_DELAY") or 0))
            finished = run(run_input, root, steps=steps, progress=report)
        sys.stdout.buffer.write(json.dumps(finished).encode("utf-8"))
        return 0
    except Exception as error:  # noqa: BLE001 — one plain line for the web app
        print(f"Research failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
