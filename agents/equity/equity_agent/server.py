"""Starts the app's own stock-data server, the only way this package reaches Yahoo Finance."""
import os
from pathlib import Path

from sentiment_agent.data_tools import StockDataServer

REPO = Path(__file__).resolve().parents[3]
AGENT_HOME = REPO / "agents" / "equity"


def documents_folder() -> Path:
    return REPO / os.environ.get("EQUITY_DOCS_DIR", "research_spec/stock_doc")


def stock_data_server() -> StockDataServer:
    node = os.environ.get("SENTIMENT_NODE", "node")
    args = [str(REPO / "node_modules" / "tsx" / "dist" / "cli.mjs"), str(REPO / "scripts" / "stock-data-mcp.ts"), "--research"]
    # The MCP client passes only a short list of variables on by default; the server needs none of the secrets in the rest.
    return StockDataServer(node, args, cwd=str(REPO))
