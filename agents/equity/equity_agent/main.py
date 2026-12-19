"""Command line.

`python -m equity_agent` reads a CompanyRef as JSON on stdin (plus an optional `docsDir`: a folder inside the documents folder to read instead of all of it) and writes the report as JSON on stdout. It calls a paid model.
`python -m equity_agent ingest SYMBOL --out DIR` only gathers a company's documents; it uses no model.
`python -m equity_agent score RUN_DIR [--docs DIR]` prints a saved report with its score worked out again; it uses no model.
"""
import argparse
import json
import os
import sys
from contextlib import nullcontext, redirect_stdout
from datetime import date
from pathlib import Path

from pydantic import ValidationError
from sentiment_agent.data_tools import DataServerUnavailable

from .ingestion.cache import FetchCache
from .ingestion.ingest import ingest
from .ingestion.yahoo import CompanyRef, IngestError, resolve_company
from .pipeline import run_pipeline, score_saved
from .agents.limits import Limits
from .server import AGENT_HOME, documents_folder, stock_data_server

RUNS = AGENT_HOME / "runs"


class SetupError(RuntimeError):
    """Something the person running this must set."""


def load_model():
    name = _model_name()
    if not name:
        raise SetupError("EQUITY_MODEL is not set. Set it to provider:model in .env.")
    from langchain.chat_models import init_chat_model

    return init_chat_model(name, max_retries=3, timeout=180, max_tokens=16_000)


def _model_name() -> str:
    return (os.environ.get("EQUITY_MODEL") or os.environ.get("SENTIMENT_MODEL") or "").strip()


def report_progress(step: str, state: str) -> None:
    """One line on stderr per change; the web app reads these."""
    print("PROGRESS " + json.dumps({"step": step, "state": state}), file=sys.stderr, flush=True)


def _ingest(args: argparse.Namespace) -> int:
    with stock_data_server() as server:
        company = resolve_company(args.symbol, args.exchange, server, date.today().isoformat())
        manifest = ingest(
            company, documents_folder(), Path(args.out), server, FetchCache(AGENT_HOME / "cache"),
            progress=lambda text: print(text, file=sys.stderr),
        )
    print(manifest.summary())
    return 0


def _request(text: str) -> tuple[CompanyRef, Path]:
    """The company, and the folder of the user's documents for it. `docsDir` may only name a folder inside the usual one."""
    body = json.loads(text)
    given = body.pop("docsDir", None) if isinstance(body, dict) else None
    company = CompanyRef.model_validate(body)
    root = documents_folder().resolve()
    if given is None:
        return company, root
    folder = Path(given).resolve()
    if folder != root and root not in folder.parents:
        raise ValueError(f"the company given is not valid: docsDir: must be inside {root.name}")
    return company, folder


def _research(args: argparse.Namespace) -> int:
    company, documents = _request(sys.stdin.buffer.read().decode("utf-8"))
    if args.findings and not args.docs:
        args.docs = str(Path(args.findings) / "docs")
    out = sys.stdout
    with redirect_stdout(sys.stderr):  # whatever a library prints must not end up in the JSON
        model = load_model()
        with nullcontext() if args.docs else stock_data_server() as server:
            report = run_pipeline(
                company, model, server, RUNS, Limits(), report_progress, docs=Path(args.docs) if args.docs else None,
                documents=documents, cache=FetchCache(AGENT_HOME / "cache"), model_name=_model_name(),
                findings=Path(args.findings) if args.findings else None,
            )
    out.write(json.dumps(report.to_wire(), ensure_ascii=False))
    out.flush()
    return 0


def _score(args: argparse.Namespace) -> int:
    report = score_saved(Path(args.run_dir), Path(args.docs or Path(args.run_dir) / "docs"))
    print(json.dumps(report.to_wire(), ensure_ascii=False))
    return 0


def _in_one_line(error: Exception) -> str:
    if isinstance(error, ValidationError):
        first = error.errors()[0]
        return f"the company given is not valid: {'.'.join(str(p) for p in first['loc'])}: {first['msg']}"
    return " ".join(str(error).split()) or type(error).__name__


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="equity_agent")
    parser.add_argument("--docs", help="reuse a folder made by ingest")
    parser.add_argument("--findings", help="write up an earlier run's research again, given its folder; needs --docs or uses that run's own")
    parser.set_defaults(run=_research)
    commands = parser.add_subparsers(dest="command")
    ingest_command = commands.add_parser("ingest", help="gather a company's documents; no model is used")
    ingest_command.add_argument("symbol")
    ingest_command.add_argument("--exchange", choices=["NSE", "BSE"], default="NSE")
    ingest_command.add_argument("--out", required=True)
    ingest_command.set_defaults(run=_ingest)
    score_command = commands.add_parser("score", help="work out a saved report's score again; no model is used")
    score_command.add_argument("run_dir")
    score_command.add_argument("--docs", default=argparse.SUPPRESS, help="the documents that run used, if its folder has none")
    score_command.set_defaults(run=_score)
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    try:
        return args.run(args)
    except (IngestError, DataServerUnavailable) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    except Exception as error:
        if args.run is not _research:
            raise
        print(f"Research failed: {_in_one_line(error)}", file=sys.stderr)
        return 1
