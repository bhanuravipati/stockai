"""Figure tables: the same shape the stock-data server returns, so every table can be read and cited one way."""
import csv
import io
import re
from datetime import date, datetime
from typing import Any

import openpyxl
from pydantic import BaseModel

UNKNOWN_UNIT = "as given in the file"
_SCALE = {
    "lakh crore": "INR Lakh Cr", "lakh crores": "INR Lakh Cr", "lakh cr": "INR Lakh Cr",
    "mn": "INR Mn", "million": "INR Mn", "millions": "INR Mn",
    "cr": "INR Cr", "crs": "INR Cr", "crore": "INR Cr", "crores": "INR Cr",
    "lakh": "INR Lakh", "lakhs": "INR Lakh", "lac": "INR Lakh", "lacs": "INR Lakh",
    "bn": "INR Bn", "billion": "INR Bn", "billions": "INR Bn",
}
_WORD = r"(lakh\s+crores?|lakh\s+cr|mn|millions?|crs?|crores?|lakhs?|lacs?|bn|billions?)\b"
_CURRENCY = r"(?:₹|`|\bRs\.?|\bINR\b|\bRupees\b)"
_DECLARED = re.compile(rf"{_CURRENCY}\s*(?:in\s+)?{_WORD}|\(\s*(?:all\s+)?(?:amounts?|figures)?\s*in\s+{_WORD}", re.IGNORECASE)
_AFTER = re.compile(rf"\s*{_WORD}", re.IGNORECASE)


class TableRow(BaseModel):
    id: str
    label: str
    unit: str
    values: dict[str, float | None]


class Table(BaseModel):
    unit: str
    rows: list[TableRow]


def _scale(match: re.Match) -> str:
    return _SCALE[" ".join(next(g for g in match.groups() if g).lower().split())]


def money_unit(text: str) -> str | None:
    """The scale a page declares for its rupee figures, such as "₹ in Mn". None when it declares none, or two."""
    found = {_scale(m) for m in _DECLARED.finditer(text)}
    return found.pop() if len(found) == 1 else None


def written_unit(text: str, end: int) -> str | None:
    """The scale written straight after a number ending at `end`, as in "₹42,015 Cr"."""
    match = _AFTER.match(text, end)
    return _scale(match) if match else None


def declares_unit(line: str) -> bool:
    return bool(_DECLARED.search(line))


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_") or "row"


def to_number(cell: Any) -> float | None:
    if isinstance(cell, bool) or cell is None:
        return None
    if isinstance(cell, (int, float)):
        return cell
    text = str(cell).strip().replace(",", "").rstrip("%").strip()
    if negative := re.fullmatch(r"\((.+)\)", text):
        text = f"-{negative.group(1)}"
    return float(text) if re.fullmatch(r"[-+]?\d+(?:\.\d+)?", text) else None


def _name(cell: Any) -> str:
    return cell.date().isoformat() if isinstance(cell, datetime) else cell.isoformat() if isinstance(cell, date) else str(cell).strip()


def _row(label: str, unit: str, columns: list[tuple[int, str]], cells: tuple, taken: set[str]) -> TableRow | None:
    values = {name: to_number(cells[i]) if i < len(cells) else None for i, name in columns}
    if all(v is None for v in values.values()):
        return None
    row_id, n = slug(label), 1
    while row_id in taken:
        n += 1
        row_id = f"{slug(label)}_{n}"
    taken.add(row_id)
    return TableRow(id=row_id, label=label, unit=unit, values=values)


SCREENER_SHEET = "Data Sheet"
_BLOCKS = {
    "PROFIT & LOSS": "annual_income", "QUARTERS": "quarterly_income", "BALANCE SHEET": "balance_sheet", "CASH FLOW": "cash_flow",
}


def _screener_unit(label: str) -> str:
    if re.search(r"shares", label, re.IGNORECASE) and not re.search(r"capital", label, re.IGNORECASE):
        return "shares"
    return "INR" if re.match(r"(face value|price)", label, re.IGNORECASE) else "INR Cr"


def _screener(rows: list[tuple]) -> dict[str, Table]:
    tables: dict[str, Table] = {}
    block: str | None = None
    columns: list[tuple[int, str]] = []
    for cells in rows:
        label = str(cells[0] or "").strip()
        heading = label.rstrip(":").upper()
        if heading in _BLOCKS:
            block, columns = _BLOCKS[heading], []
        elif heading == "PRICE":
            if price := _row("Price", "INR", columns, cells, set()):
                tables["prices"] = Table(unit="INR", rows=[price])
            block = None
        elif heading in ("META", "DERIVED"):
            block = None
        elif label == "Report Date":
            columns = [(i, _name(c)) for i, c in enumerate(cells) if i and c is not None]
        elif block and label and columns:
            table = tables.setdefault(block, Table(unit="INR Cr", rows=[]))
            if row := _row(label, _screener_unit(label), columns, cells, {r.id for r in table.rows}):
                table.rows.append(row)
    return {name: table for name, table in tables.items() if table.rows}


def _plain(rows: list[tuple]) -> Table | None:
    """A sheet with labels down the side and a header row, or label and value pairs."""
    rows = [r for r in rows if any(c is not None and str(c).strip() for c in r)]
    start = next((i for i, r in enumerate(rows) if sum(c is not None and str(c).strip() != "" for c in r) >= 2), None)
    if start is None:
        return None
    header = rows[start]
    first = next(i for i, c in enumerate(header) if c is not None and str(c).strip()) if header[0] is None else 0
    heads = [(i, c) for i, c in enumerate(header) if i > first and c is not None and str(c).strip()]
    # A first row of figures is not a header, unless the figures are years.
    has_header = any(to_number(c) is None or 1990 <= to_number(c) <= 2100 for _, c in heads)
    columns = [(i, _name(c)) for i, c in heads] if has_header else [(heads[0][0], "value")]
    unit = money_unit(" ".join(str(c) for r in rows[: start + 3] for c in r if c is not None)) or UNKNOWN_UNIT
    out: list[TableRow] = []
    for cells in rows[start + has_header :]:
        label = str(cells[first] or "").strip() if first < len(cells) else ""
        if label and (row := _row(label, unit, columns, cells, {r.id for r in out})):
            out.append(row)
    return Table(unit=unit, rows=out) if out else None


def read_sheets(data: bytes, suffix: str) -> dict[str, list[tuple]]:
    if suffix == ".csv":
        text = data.decode("utf-8-sig", errors="replace")
        return {"table": [tuple(c if c.strip() else None for c in r) for r in csv.reader(io.StringIO(text))]}
    # data_only gives saved results; a formula that was never calculated reads as blank.
    book = openpyxl.load_workbook(io.BytesIO(data), data_only=True)
    return {sheet.title: list(sheet.iter_rows(values_only=True)) for sheet in book.worksheets}


def parse_workbook(data: bytes, suffix: str) -> dict[str, Table]:
    sheets = read_sheets(data, suffix)
    export = sheets.get(SCREENER_SHEET)
    if export and str(export[0][0] or "").strip().upper() == "COMPANY NAME":
        return _screener(export)
    tables = {slug(name): _plain(rows) for name, rows in sheets.items()}
    return {name: table for name, table in tables.items() if table}
