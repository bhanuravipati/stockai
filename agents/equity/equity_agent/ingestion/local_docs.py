"""Finds the user's documents for one company. A file is judged by what it says, never by its name."""
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from .manifest import Rejected
from .parser import UnsupportedDocument, company_names, read_cover, same_company

Kind = Literal["presentation", "annual_report", "transcript", "history", "other"]
UNKNOWN_PERIOD = "period unknown"
WORKBOOKS = (".xlsx", ".xlsm", ".csv")

_CALL = r"(?:earnings|conference|con-?call|call)"
_KINDS: list[tuple[Kind, re.Pattern]] = [
    ("transcript", re.compile(rf"transcript\b.{{0,80}}?\b{_CALL}|\b{_CALL}\b.{{0,40}}?transcript", re.I | re.S)),
    ("presentation", re.compile(r"(?:investors?'?|earnings|results?|analysts?'?|corporate)\s+(?:\w+\s+)?presentation", re.I)),
    ("annual_report", re.compile(r"annual\s+report", re.I)),
]
_MONTHS = {m: i for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split(), 1)}
_MONTH = rf"({'|'.join(_MONTHS)})[a-z]*"
_DAY = r"\d{1,2}(?:st|nd|rd|th)?"
_ENDED = re.compile(
    rf"\bended\s+(?:as\s+)?(?:on\s+)?(?:{_MONTH}\.?\s+{_DAY},?\s+(\d{{4}})|{_DAY}\s+{_MONTH}\.?,?\s+(\d{{4}}))", re.I
)
_FY = r"(?:20)?(\d{2})(?:\s*[-–/]\s*(?:20)?(\d{2}))?\b"
_QUARTER = re.compile(rf"\bQ([1-4])\b[^\n]{{0,12}}?\bFY\s*'?\s*{_FY}", re.I)
_YEAR = re.compile(rf"\b(?:FY|financial\s+year|fiscal\s+year|annual\s+report)\s*:?\s*(?:for\s+)?(?:FY\s*)?'?{_FY}", re.I)
_SYMBOL = re.compile(r"\bsymbol\s*[:\-–]+\s*([A-Z0-9&-]+)", re.I)
_EXCHANGE = re.compile(r"stock exchange|^bse\b", re.I)


@dataclass(frozen=True)
class LocalDoc:
    path: Path
    kind: Kind
    period: str
    latest: bool


def _kind(cover: str) -> Kind:
    # A covering letter may mention other documents; what it encloses is named first.
    hits = [(match.start(), kind) for kind, pattern in _KINDS if (match := pattern.search(cover))]
    return min(hits)[1] if hits else "other"


def _quarter_of(month: int, year: int) -> str:
    """The Indian financial year runs April to March."""
    return f"Q{(month - 4) % 12 // 3 + 1} FY{(year + (month > 3)) % 100:02d}"


def _find_year(text: str) -> str | None:
    match = _YEAR.search(text)
    return f"FY{match.group(2) or match.group(1)}" if match else None


def _find_quarter(text: str) -> str | None:
    # A date in words comes from the covering letter; "Q4 FY26" may be a header left over from an older deck.
    if ended := _ENDED.search(text):
        month = (ended.group(1) or ended.group(3))[:3].lower()
        return _quarter_of(_MONTHS[month], int(ended.group(2) or ended.group(4)))
    match = _QUARTER.search(text)
    return f"Q{match.group(1)} FY{match.group(3) or match.group(2)}" if match else None


def _period(cover: str, kind: Kind) -> str:
    text = re.sub(r"\s+", " ", cover)
    if kind == "annual_report":
        found = _find_year(text) or (_find_quarter(text) or "").removeprefix("Q4 ")
    else:
        found = _find_quarter(text) or (_find_year(text) if kind != "other" else None)
    return found or UNKNOWN_PERIOD


def _order(period: str) -> int:
    match = re.fullmatch(r"(?:Q(\d) )?FY(\d{2})", period)
    return int(match.group(2)) * 4 + int(match.group(1) or 4) if match else -1


def _belongs(cover: str, symbol: str, name: str) -> bool:
    if workbook := re.search(r"^COMPANY NAME\s+(.+?)(?:\s+https?://|$)", cover, re.M):
        return same_company(workbook.group(1), name)
    if symbols := {s.upper() for s in _SYMBOL.findall(cover)}:
        return symbol.upper() in symbols
    if named := [n for n in company_names(cover) if not _EXCHANGE.search(n)]:
        # The document is about the company it names most; others may only be mentioned.
        most = max(named, key=lambda n: sum(same_company(n, other) for other in named))
        return same_company(most, name)
    return any(same_company(line, name) for line in cover.split("\n") if line.strip())


def _in_symbol_folder(path: Path, folder: Path, symbol: str) -> bool:
    return any(part.upper() == symbol.upper() for part in path.relative_to(folder).parts[:-1])


def find_documents(folder: Path, symbol: str, company_name: str) -> tuple[list[LocalDoc], list[Rejected]]:
    folder = Path(folder)
    if not folder.is_dir():
        return [], []
    found: list[tuple[Path, Kind, str]] = []
    rejected: list[Rejected] = []
    for path in sorted(p for p in folder.rglob("*") if p.is_file() and not p.name.startswith((".", "~"))):
        claimed = _in_symbol_folder(path, folder, symbol)
        try:
            cover = read_cover(path)
        except UnsupportedDocument as error:
            reason = str(error).removeprefix(f"{path.name}: ")
            if not claimed:
                reason += ", so whose document it is cannot be told"
            rejected.append(Rejected(what=path.name, reason=reason))
            continue
        if claimed or _belongs(cover, symbol, company_name):
            kind: Kind = "history" if path.suffix.lower() in WORKBOOKS else _kind(cover)
            found.append((path, kind, UNKNOWN_PERIOD if kind == "history" else _period(cover, kind)))

    docs: list[LocalDoc] = []
    for kind in ("annual_report", "presentation", "transcript", "history", "other"):
        mine = [(p, period) for p, k, period in found if k == kind]
        dated = sorted((d for d in mine if _order(d[1]) >= 0), key=lambda d: -_order(d[1]))
        # One of each, plus the previous call so a change of tone can be seen.
        keep = {"annual_report": 1, "presentation": 1, "transcript": 2}.get(kind, len(dated))
        docs += [LocalDoc(p, kind, period, i == 0) for i, (p, period) in enumerate(dated[:keep])]
        docs += [LocalDoc(p, kind, period, False) for p, period in mine if _order(period) < 0]
        rejected += [
            Rejected(what=p.name, reason=f"a newer {kind.replace('_', ' ')} ({dated[0][1]}) is used") for p, _ in dated[keep:]
        ]
    return docs, rejected
