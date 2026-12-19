"""Five very different real companies, recorded once, so every later test can run on all of them offline."""
import json
from collections import namedtuple
from datetime import datetime
from pathlib import Path

import pytest

from equity_agent.ingestion.cache import FetchCache
from equity_agent.ingestion.ingest import ingest
from equity_agent.ingestion.yahoo import CompanyRef
from fakes import FakeServer
from make_docs import PORTRAIT, SLIDE, lines, make_pdf, make_xlsx

FIXTURES = Path(__file__).parent / "fixtures"
# A lender with documents, a dollar reporter, an insurer, a loss-maker, and a REIT Yahoo knows little about.
COMPANIES = ["MUTHOOTFIN", "INFY", "LICI", "SWIGGY", "EMBASSY"]

Ingested = namedtuple("Ingested", "company manifest docs")


def _date(cell):
    return datetime.fromisoformat(cell) if isinstance(cell, str) and cell[:2] == "20" else cell


def write_documents(symbol: str, folder: Path) -> None:
    source = FIXTURES / symbol
    if (source / "documents.json").exists():
        docs = json.loads((source / "documents.json").read_text(encoding="utf8"))
        name = json.loads((source / "yahoo.json").read_text(encoding="utf8"))["company"]["name"]
        cover = (PORTRAIT, lines(50, 60, f"Symbol: {symbol}", "Re: Investor Presentation: Quarter and Half year", "ended September 30, 2026", f"For {name}"))
        slides = [(SLIDE, lines(60, 60, *body, size=18, gap=30)) for body in docs["presentation"]]
        (folder / "deck.pdf").write_bytes(make_pdf([cover, *slides]))
        (folder / "book.xlsx").write_bytes(make_xlsx({"Data Sheet": [[_date(c) for c in row] for row in docs["workbook"]]}))
        report = ["# Annual Report for Financial Year 2025-26", name]
        for title, body in docs["annual_report"].items():
            report += [f"# {title}", *body]
        (folder / "report.txt").write_text("\n".join(report), encoding="utf8")
    for extra in source.glob("*.txt"):
        (folder / extra.name).write_bytes(extra.read_bytes())


@pytest.fixture(scope="session")
def ingested(tmp_path_factory):
    """ingested(symbol) → (company, manifest, docs folder), built once per test session."""
    done: dict[str, Ingested] = {}

    def get(symbol: str) -> Ingested:
        if symbol not in done:
            root = tmp_path_factory.mktemp(symbol)
            (root / "in" / symbol).mkdir(parents=True)
            write_documents(symbol, root / "in" / symbol)
            recorded = json.loads((FIXTURES / symbol / "yahoo.json").read_text(encoding="utf8"))
            company = CompanyRef(**recorded["company"])
            server = FakeServer({k: ("", sources, False) for k, sources in recorded["answers"].items()})
            manifest = ingest(company, root / "in", root / "docs", server, FetchCache(root / "cache"))
            done[symbol] = Ingested(company, manifest, root / "docs")
        return done[symbol]

    return get
