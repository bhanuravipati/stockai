"""`python -m sentiment_agent`: ResearchInput JSON on stdin, ResearchResult JSON on stdout."""
import json
import os
import sys
import tempfile
from contextlib import ExitStack
from pathlib import Path

from dotenv import load_dotenv

from .agent import run_research
from .contract import ResearchInput
from .data_tools import DataServerUnavailable, StockDataServer

REPO = Path(__file__).resolve().parents[3]
# The server's own messages (Yahoo notices) go here, not into the progress stream the web app reads.
SERVER_LOG = Path(tempfile.gettempdir()) / "nebulion-stock-data-mcp.log"


def stock_data_server() -> StockDataServer:
    """The stock-data MCP server (scripts/stock-data-mcp.ts), started for this run."""
    try:
        errlog = open(SERVER_LOG, "a", encoding="utf-8")  # noqa: SIM115 — lives as long as the process
    except OSError:
        errlog = sys.stderr  # a log we cannot open must not cost the run its data tools
    server = StockDataServer(
        "node",
        [str(REPO / "node_modules" / "tsx" / "dist" / "cli.mjs"), str(REPO / "scripts" / "stock-data-mcp.ts")],
        cwd=str(REPO),
        errlog=errlog,
    )
    return server.__enter__()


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
        with ExitStack() as stack:
            data_server, data_off = None, "turned off"
            if os.environ.get("STOCK_DATA_MCP", "").strip().lower() != "off":
                try:
                    data_server = stock_data_server()
                    stack.callback(data_server.__exit__, None, None, None)
                except DataServerUnavailable as error:
                    data_off = str(error)
            result = run_research(
                ResearchInput.model_validate_json(raw),
                init_chat_model(model_name, max_retries=8),
                DuckDuckGoBackend(),
                progress=report_progress,
                data_server=data_server,
                data_off=data_off,
            )
        sys.stdout.buffer.write(result.model_dump_json(by_alias=True).encode("utf-8"))
        return 0
    except Exception as error:
        print(f"Research failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    load_dotenv()
    raise SystemExit(main())
