"""Yahoo Finance, through the stock-data server: everything in a run that is not one of the user's files."""
import json
import re
from typing import Any, Protocol

from pydantic import BaseModel, ConfigDict, Field

from .cache import FetchCache
from .docs_folder import DocsFolder
from .manifest import DocKind, Rejected
from .parser import Section
from .tables import Table


class IngestError(RuntimeError):
    """The run cannot go on; the message is for the user."""


class CompanyNotFound(IngestError):
    pass


class MissingStatements(IngestError):
    pass


class CompanyRef(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    symbol: str = Field(pattern=r"^[A-Z0-9&_-]{1,30}$")
    name: str = Field(min_length=1)
    exchange: str = Field(pattern=r"^(NSE|BSE)$")
    sector: str | None = None
    industry: str | None = None
    today: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class Server(Protocol):
    def call(self, name: str, arguments: dict[str, Any]) -> tuple[str, list[dict[str, Any]], bool]: ...


NUMERIC_CODE = "Yahoo Finance does not know BSE's numeric codes. Use the company's trading symbol instead."


def _given(text: str, field: str) -> str | None:
    match = re.search(rf"^{field}: (.+)$", text, re.MULTILINE)
    value = match.group(1).strip() if match else ""
    return value if value and value != "not given" else None


def resolve_company(symbol: str, exchange: str, server: Server, today: str) -> CompanyRef:
    symbol = symbol.strip().upper()
    if suffix := re.search(r"\.(NS|BO)$", symbol):
        symbol, exchange = symbol[:-3], "BSE" if suffix.group(1) == "BO" else "NSE"
    text, _, failed = server.call("company_profile", {"symbol": symbol, "exchange": exchange})
    name = None if failed else _given(text, "Name")
    if not name:
        hint = NUMERIC_CODE if symbol.isdigit() else "Check the symbol."
        raise CompanyNotFound(f"No company was found for {symbol} on {exchange}. {hint}")
    return CompanyRef(
        symbol=symbol, name=name, exchange=exchange, sector=_given(text, "Sector"), industry=_given(text, "Industry"), today=today
    )


STATEMENTS = [(s, p) for s in ("income", "balance", "cash_flow") for p in ("annual", "quarterly")]
TABLES: list[tuple[str, str, DocKind]] = [
    ("company_profile", "ratios/company_profile.json", "profile"),
    ("key_ratios", "ratios/key_ratios.json", "ratios"),
    ("price_performance", "ratios/price_performance.json", "ratios"),
    ("peer_comparison", "peers/peer_comparison.json", "peers"),
    ("ownership", "ownership/ownership.json", "ownership"),
    ("market_series", "macro/market_series.json", "macro"),
]


class _NoData(RuntimeError):
    pass


def _fetch(server: Server, cache: FetchCache, company: CompanyRef, tool: str, **args: str) -> list[dict[str, Any]]:
    if tool == "market_series":
        ticker, arguments = "MARKET", {}
    else:
        ticker = f"{company.symbol}.{company.exchange}"
        arguments = {"symbol": company.symbol, "exchange": company.exchange, **args}

    def ask() -> bytes:
        text, sources, _ = server.call(tool, arguments)
        if not sources:  # a failure, or no data: either way, ask again next time
            raise _NoData(text)
        return json.dumps(sources).encode()

    return json.loads(cache.get_or_fetch(ticker, company.today, "-".join([tool, *args.values()]), ask))


MAX_EV_TO_EBITDA = 200


def _drop_mixed_currencies(table: Table, rejected: list[Rejected]) -> None:
    """Yahoo divides a rupee enterprise value by dollar EBITDA for some companies, giving multiples near 1,000."""
    for row in table.rows:
        if row.id.endswith("evToEbitda") and any(abs(v or 0) > MAX_EV_TO_EBITDA for v in row.values.values()):
            row.values = dict.fromkeys(row.values)
            rejected.append(Rejected(what=f"EV/EBITDA of {row.id.split('.')[0]}", reason="Yahoo's figure mixes two currencies or has almost no EBITDA behind it."))


def add_yahoo(
    docs: DocsFolder, company: CompanyRef, server: Server, cache: FetchCache, rejected: list[Rejected]
) -> dict[str, Table]:
    """Writes every Yahoo table and article to /docs. Returns the tables by path."""
    tables: dict[str, Table] = {}

    def add(tool: str, path: str, kind: DocKind, basis=None, **args: str) -> None:
        try:
            [source] = _fetch(server, cache, company, tool, **args)
        except _NoData as error:
            what = " ".join([*reversed(args.values()), tool]).replace("_", " ")
            rejected.append(Rejected(what=f"Yahoo Finance {what}", reason=str(error)))
            return
        tables[path] = Table.model_validate(source["table"])
        _drop_mixed_currencies(tables[path], rejected)
        converted = re.search(r"converted from \w+ at \d+(?:\.\d+)?", source["text"])
        note = f"{converted.group()}, today's rate for every period" if converted else ""
        docs.add_table(path, kind, source["title"], tables[path], source["url"], text=source["text"], note=note, basis=basis)

    for statement, period in STATEMENTS:
        # Yahoo carries the group's accounts where a company publishes both.
        path = f"statements/{period}_{statement}.json"
        add("financial_statements", path, "statement", "consolidated", statement=statement, period=period)
    for tool, path, kind in TABLES:
        add(tool, path, kind)
    try:
        for n, article in enumerate(_fetch(server, cache, company, "company_news"), 1):
            section = Section(section_id=f"news_{n}", title=article["title"], text=article["text"], page=1)
            dated = re.search(r"\d{4}-\d{2}-\d{2}", article["text"])
            docs.add_text(f"news/{n}", "news", article["title"], dated.group() if dated else "date unknown", article["url"], [section])
    except _NoData as error:
        rejected.append(Rejected(what="Yahoo Finance company news", reason=str(error)))
    return tables
