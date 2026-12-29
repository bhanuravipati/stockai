"""Stage 1: builds a run's /docs folder from the user's files and Yahoo Finance. No model is involved."""
import dataclasses
import hashlib
import json
import re
from collections.abc import Callable
from datetime import date
from pathlib import Path

from .cache import FetchCache
from .docs_folder import DocsFolder
from .local_docs import UNKNOWN_PERIOD, LocalDoc, find_documents
from .manifest import DocKind, Manifest, Rejected
from .parser import PARSER_VERSION, ParsedDoc, Section, UnsupportedDocument, parse_document
from .tables import Table, TableRow, slug
from .yahoo import NUMERIC_CODE, CompanyRef, MissingStatements, Server, add_yahoo

TOLERANCE = 0.001
STALE_DAYS = 200

_LEADERS = r"(?:chair\w*|managing director|\bmd\b|\bceo\b|chief executive|directors)"
_MANAGEMENT = re.compile(
    rf"management['’]?s?\s+discussion|{_LEADERS}['’]?s?\b.{{0,40}}(?:message|letter|statement|desk|speech|review)"
    rf"|(?:message|letter|statement)\s+(?:from|by|of)\s+(?:the\s+|our\s+)?{_LEADERS}",
    re.I,
)
# kind → (folder under /docs, title shown in citations)
_PLACES: dict[str, tuple[str, str]] = {
    "presentation": ("presentations", "Investor presentation"),
    "annual_report": ("annual_reports", "Annual report"),
    "transcript": ("transcripts", "Earnings-call transcript"),
}
EXPECTED = {
    "annual_report": "annual report",
    "presentation": "investor presentation",
    "transcript": "earnings-call transcript",
    "history": "workbook with a longer financial history",
}


def _parse(doc: LocalDoc, company: CompanyRef, cache: FetchCache) -> ParsedDoc:
    """Long reports take a minute to parse, so the result is kept under the file's own fingerprint."""
    digest = hashlib.sha256(doc.path.read_bytes() + doc.path.suffix.lower().encode()).hexdigest()[:24]

    def work() -> bytes:
        return json.dumps(dataclasses.asdict(parse_document(doc.path, company.name)), default=lambda t: t.model_dump()).encode()

    raw = json.loads(cache.get_or_fetch(company.symbol, digest, f"parsed-v{PARSER_VERSION}", work))
    raw["sections"] = [Section(**s) for s in raw["sections"]]
    raw["tables"] = {k: Table.model_validate(t) for k, t in raw["tables"].items()}
    return ParsedDoc(**raw)


# Workbook lines that mean exactly the same as a Yahoo line.
SAME_LINE = {"sales": "revenue", "net_profit": "netIncome", "cash_from_operating_activity": "operatingCashFlow"}
COMPARED = {
    "annual_income": "statements/annual_income.json",
    "quarterly_income": "statements/quarterly_income.json",
    "cash_flow": "statements/annual_cash_flow.json",
}


def _rows(table: Table | None) -> dict[str, TableRow]:
    return {r.id: r for r in table.rows} if table else {}


def _compare(tables: dict[str, Table], yahoo: dict[str, Table], name: str) -> tuple[list[str], bool]:
    """(figures that differ, whether net profit agrees in every period both have)."""
    conflicts: list[str] = []
    profit_agrees: list[bool] = []
    for ours, theirs in COMPARED.items():
        mine, other = _rows(tables.get(ours)), _rows(yahoo.get(theirs))
        for line, field in SAME_LINE.items():
            if line not in mine or field not in other:
                continue
            for period, value in mine[line].values.items():
                against = other[field].values.get(period)
                if value is None or against is None:
                    continue
                same = abs(value - against) <= TOLERANCE * max(abs(value), abs(against))
                if line == "net_profit":
                    profit_agrees.append(same)
                if not same:
                    conflicts.append(
                        f"{mine[line].label}, period ending {period}: {name} has ₹{value:,.2f} Cr, Yahoo Finance has ₹{against:,.2f} Cr"
                    )
    return conflicts, bool(profit_agrees) and all(profit_agrees)


def _add_document(docs: DocsFolder, doc: LocalDoc, parsed: ParsedDoc, yahoo: dict[str, Table], converted: bool) -> list[str]:
    name, stem, conflicts = doc.path.name, slug(doc.path.stem), []
    if parsed.tables:
        agrees = False
        if not converted:  # a figure converted from dollars can only be near the original
            conflicts, agrees = _compare(parsed.tables, yahoo, name)
        folder = docs.free_name("history", stem)
        for key, table in parsed.tables.items():
            title = f"{name}: {key.replace('_', ' ')}"
            docs.add_table(f"history/{folder}/{key}.json", "history", title, table, name, basis="consolidated" if agrees else None)
    if parsed.sections:
        place, title = _PLACES.get(doc.kind, ("other", name))
        undated = doc.period == UNKNOWN_PERIOD
        folder = docs.free_name(place, stem if undated or place == "other" else slug(doc.period))
        note = "its date is not known; do not call it the latest" if undated else ""
        kind: DocKind = doc.kind if doc.kind in _PLACES else "other"
        docs.add_text(f"{place}/{folder}", kind, title, doc.period, name, parsed.sections, note)
        if doc.kind == "annual_report" and (own := [s for s in parsed.sections if _MANAGEMENT.search(s.title)]):
            docs.add_text(f"management/{folder}", "management", "Annual report: management's own sections", doc.period, name, own, note)
    return conflicts


def _has_accounts(yahoo: dict[str, Table], used: list[tuple[LocalDoc, ParsedDoc]]) -> bool:
    """Income and balance-sheet figures from Yahoo, one workbook, or an annual report, which holds both."""
    return (
        {"statements/annual_income.json", "statements/annual_balance.json"} <= set(yahoo)
        or any({"annual_income", "balance_sheet"} <= set(parsed.tables) for _, parsed in used)
        or any(doc.kind == "annual_report" for doc, _ in used)
    )


def ingest(
    company: CompanyRef,
    docs_folder: Path,
    out: Path,
    server: Server,
    cache: FetchCache,
    progress: Callable[[str], None] = lambda _: None,
) -> Manifest:
    local, rejected = find_documents(docs_folder, company.symbol, company.name)
    docs = DocsFolder(Path(out))
    yahoo = add_yahoo(docs, company, server, cache, rejected)
    converted = any(d.note for d in docs.docs if d.kind == "statement")
    conflicts: list[str] = []
    used: list[tuple[LocalDoc, ParsedDoc]] = []
    for doc in local:
        progress(f"Reading {doc.path.name}")
        try:
            parsed = _parse(doc, company, cache)
        except UnsupportedDocument as error:
            rejected.append(Rejected(what=doc.path.name, reason=str(error).removeprefix(f"{doc.path.name}: ")))
            continue
        conflicts += _add_document(docs, doc, parsed, yahoo, converted)
        used.append((doc, parsed))

    if not _has_accounts(yahoo, used):
        hint = NUMERIC_CODE if company.symbol.isdigit() else "Add its annual report, or a workbook of its accounts, to the documents folder."
        raise MissingStatements(f"No income and balance-sheet figures were found for {company.symbol}. {hint}")

    kinds = {doc.kind for doc, _ in used}
    missing = [label for kind, label in EXPECTED.items() if kind not in kinds]
    quarterly = _rows(yahoo.get("statements/quarterly_income.json")).values()
    newest = max((k for r in quarterly for k, v in r.values.items() if v is not None), default=None)
    if newest and (date.fromisoformat(company.today) - date.fromisoformat(newest)).days > STALE_DAYS:
        missing.append(f"recent quarterly figures (Yahoo Finance's latest quarter ended {newest})")
    manifest = Manifest(
        symbol=company.symbol, company_name=company.name, exchange=company.exchange, as_of=company.today,
        docs=docs.docs, missing=missing, rejected=rejected, conflicts=conflicts,
    )
    manifest.save(Path(out))
    return manifest
