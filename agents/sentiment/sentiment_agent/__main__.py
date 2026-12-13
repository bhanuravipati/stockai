"""`python -m sentiment_agent`: ResearchInput JSON on stdin, ResearchResult JSON on stdout."""
import json
import os
import sys

from dotenv import load_dotenv

from .agent import run_research
from .contract import ResearchInput


def report_progress(step: str, state: str) -> None:
    """One line on stderr per change; the web app reads these."""
    print("PROGRESS " + json.dumps({"step": step, "state": state}), file=sys.stderr, flush=True)


def main(stdin: str | None = None) -> int:
    try:
        model_name = os.environ.get("SENTIMENT_MODEL", "").strip()
        if not model_name:
            raise RuntimeError("SENTIMENT_MODEL is not set. Set it to provider:model in .env.")
        from langchain.chat_models import init_chat_model

        from .search_backends import DuckDuckGoBackend

        raw = stdin if stdin is not None else sys.stdin.buffer.read().decode("utf-8")
        result = run_research(
            ResearchInput.model_validate_json(raw),
            init_chat_model(model_name, max_retries=8),
            DuckDuckGoBackend(),
            progress=report_progress,
        )
        sys.stdout.buffer.write(result.model_dump_json(by_alias=True).encode("utf-8"))
        return 0
    except Exception as error:
        print(f"Research failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    load_dotenv()
    raise SystemExit(main())
