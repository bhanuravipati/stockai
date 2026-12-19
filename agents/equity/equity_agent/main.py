"""Command line. `python -m equity_agent ingest SYMBOL --out DIR` gathers a company's documents; it uses no model."""
import argparse
import sys
from datetime import date
from pathlib import Path

from sentiment_agent.data_tools import DataServerUnavailable

from .ingestion.cache import FetchCache
from .ingestion.ingest import ingest
from .ingestion.yahoo import IngestError, resolve_company
from .server import AGENT_HOME, documents_folder, stock_data_server


def _ingest(args: argparse.Namespace) -> int:
    with stock_data_server() as server:
        company = resolve_company(args.symbol, args.exchange, server, date.today().isoformat())
        manifest = ingest(
            company, documents_folder(), Path(args.out), server, FetchCache(AGENT_HOME / "cache"),
            progress=lambda text: print(text, file=sys.stderr),
        )
    print(manifest.summary())
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="equity_agent")
    commands = parser.add_subparsers(dest="command", required=True)
    ingest_command = commands.add_parser("ingest", help="gather a company's documents; no model is used")
    ingest_command.add_argument("symbol")
    ingest_command.add_argument("--exchange", choices=["NSE", "BSE"], default="NSE")
    ingest_command.add_argument("--out", required=True)
    ingest_command.set_defaults(run=_ingest)
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    try:
        return args.run(args)
    except (IngestError, DataServerUnavailable) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
