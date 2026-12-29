"""Reporting periods: reading them in the many ways documents write them, and tying each figure to its column."""
import re
from dataclasses import dataclass

_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
_SPAN = {"year": "Y", "twelve months": "Y", "quarter": "Q", "three months": "Q", "half year": "H", "six months": "H", "nine months": "9M"}

_FISCAL = r"F\.?\s?Y\.?\s*'?"
_MONTH = r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
_PERIOD = re.compile(
    rf"(?<![\w.])(?:"
    rf"(?:(?P<part>Q[1-4]|H[12]|9M)\s*[-,']?\s*)?(?:{_FISCAL}(?P<fy>(?:20)?\d\d)(?:\s*[-–/]\s*(?P<fy_to>(?:20)?\d\d))?)"
    rf"|(?:(?:for\s+the\s+)?(?P<span>year|twelve\s+months|quarter|three\s+months|half[\s-]*year|six\s+months|nine\s+months)\s+(?:ended|ending|to)\s+(?:on\s+)?)?"
    rf"(?:(?P<iso>20\d\d-\d\d-\d\d)|(?P<dmy>\d{{1,2}}[./-]\d{{1,2}}[./-]20\d\d)"
    rf"|{_MONTH}\.?\s+\d{{1,2}}(?:st|nd|rd|th)?,?\s+20\d\d|\d{{1,2}}(?:st|nd|rd|th)?\s+{_MONTH}\.?,?\s+20\d\d|{_MONTH}\.?(?:\s*[-'’]\s*|\s+)(?:20\d\d|\d\d(?!\d)))"
    rf"|(?P<range>20\d\d[-–]\d\d(?!\d|-))"
    rf")(?![\w]|[.,]\d)",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class Period:
    year: int  # when it ends
    month: int
    span: str | None  # Q, H, 9M, Y; None for a date, which may be the end of any of them
    year_end: int = 3

    def __str__(self) -> str:
        date = f"{_MONTHS[self.month - 1].title()}-{self.year % 100:02d}"
        if self.span is None:
            return date
        into = (self.month - self.year_end) % 12  # months of the financial year gone by
        fiscal = f"FY{(self.year + (self.month > self.year_end)) % 100:02d}"
        if self.span == "Y":
            return fiscal if into == 0 else f"year to {date}"
        if into % 3:
            return f"{ {'Q': 'quarter', 'H': 'half year', '9M': 'nine months'}[self.span]} to {date}"
        number = (into or 12) // 3
        return f"Q{number} {fiscal}" if self.span == "Q" else f"9M {fiscal}" if self.span == "9M" else f"H{(number + 1) // 2} {fiscal}"


def _full(year: str) -> int:
    return int(year) % 100 + 2000


def _read(match: re.Match, year_end: int) -> Period | None:
    if match["fy"] or match["range"]:
        year = _full(match["fy_to"] or match["fy"]) if match["fy"] else _full(match["range"][-2:])
        part = (match["part"] or "").upper()
        span = "9M" if part == "9M" else part[:1] or "Y"
        back = {"": 0, "Q1": 9, "Q2": 6, "Q3": 3, "Q4": 0, "H1": 6, "H2": 0, "9M": 3}[part]
        months = year * 12 + year_end - 1 - back
        return Period(months // 12, months % 12 + 1, span, year_end)
    words = " ".join((match["span"] or "").lower().replace("-", " ").split()).replace("halfyear", "half year")
    if match["iso"]:
        year, month = int(match["iso"][:4]), int(match["iso"][5:7])
    elif match["dmy"]:
        _, month, year = (int(x) for x in re.split(r"[./-]", match["dmy"]))
    else:
        name = next(m for m in re.finditer(_MONTH, match.group(), re.IGNORECASE))
        month = _MONTHS.index(name.group()[:3].lower()) + 1
        year = _full(re.findall(r"\d+", match.group())[-1])
    return Period(year, month, _SPAN.get(words), year_end) if 1 <= month <= 12 else None


def find_periods(text: str, year_end: int = 3) -> list[tuple[int, int, Period]]:
    return [(m.start(), m.end(), p) for m in _PERIOD.finditer(text) if (p := _read(m, year_end))]


def parse_period(text: str, year_end: int = 3) -> Period | None:
    found = find_periods(text, year_end)
    return found[0][2] if found else None


def same_period(a: Period, b: Period) -> bool:
    return (a.year, a.month) == (b.year, b.month) and (a.span == b.span or a.span is None or b.span is None)


# ---- tying figures to columns ----

UNCLEAR = "[The column headings above are unclear in the file. Do not state a period for the figures below them.]"
UNNAMED = "[Chart values; the file does not say what they measure]"
_GROWTH = re.compile(r"\b(YoY|QoQ|Y-o-Y|Q-o-Q|growth)\s*\(?\s*%?\s*\)?", re.IGNORECASE)
_FILLER = re.compile(
    r"(?:\||\bas\s+(?:at|on|of)\b|\bfor\s+the\b|\((?:un)?audited\)|\b(?:un)?audited\b|\brestated\b|\((?!\s*₹)[^()\d]{0,40}\)|\(?\s*₹?\s*in\s+\w+\s*\)?|%|[*#^])",
    re.IGNORECASE,
)
_CELL = re.compile(r"\(?[-+]?₹?\d[\d,]*(?:\.\d+)?\)?%?|[-–—]|N\.?A\.?|nil", re.IGNORECASE)
_ENDED = re.compile(r"(?:year|quarter|half[\s-]*year|months)\s+ended", re.IGNORECASE)
_PATIENCE = 8  # lines that fit no column before a heading is taken to be finished with


@dataclass
class _Heading:
    columns: list[str]
    periods: list[Period | None]
    has_note: bool


def _heading(line: str) -> _Heading | None | bool:
    """The columns a line names; False when it names some but cannot be trusted; None when it is not a heading."""
    marks = [(s, e, p, None) for s, e, p in find_periods(line)]
    if len(marks) < 2:
        return None
    marks += [(m.start(), m.end(), None, m.group()) for m in _GROWTH.finditer(line)]
    marks.sort(key=lambda m: m[0])
    if _FILLER.sub("", line[marks[-1][1] :]).strip():
        return None
    between = [_FILLER.sub("", line[a[1] : b[0]]).strip() for a, b in zip(marks, marks[1:])]
    if any(between):
        return None
    before = _FILLER.sub("", line[: marks[0][0]]).strip()
    if len(before) > 60:
        return None
    periods = [m[2] for m in marks]
    named = [p for p in periods if p]
    if len(set(named)) < len(named) or re.search(r"\d", before):
        return False
    growth = {"y": "YoY (%)", "q": "QoQ (%)", "g": "Growth (%)"}
    columns = [str(p) if p else growth[text[0].lower()] for _, _, p, text in marks]
    return _Heading(columns, periods, bool(re.search(r"\bnotes?\b", before, re.IGNORECASE)))


def _cells(line: str, heading: _Heading) -> tuple[str, list[str]] | None:
    words = line.split()
    cells: list[str] = []
    while words and (words[-1] == "|" or _CELL.fullmatch(words[-1])):
        if (word := words.pop()) != "|":
            cells.insert(0, word)
    extra = len(cells) - len(heading.columns)
    if extra == 1 and heading.has_note and re.fullmatch(r"\d{1,2}(?:\.\d{1,2})?", cells[0]):
        cells = cells[1:]
    elif extra:
        return None
    if not any(re.search(r"\d", c) for c in cells):
        return None
    return " ".join(w for w in words if w != "|" or len(words) > 1).strip(" |"), cells


def _number(cell: str) -> float | None:
    digits = re.sub(r"[^\d.]", "", cell)
    if not digits.strip("."):
        return None
    return -float(digits) if cell.startswith(("(", "-")) and len(cell) > 1 else float(digits)


def _contradicted(heading: _Heading, rows: list[list[str]]) -> bool:
    """Whether the table's own growth column disagrees with the order of its headings."""
    tested = wrong = 0
    for i, name in enumerate(heading.columns):
        gap = {"YoY (%)": 12, "QoQ (%)": 3}.get(name)
        if not gap:
            continue
        pair = next(
            ((a, b) for a, p in enumerate(heading.periods) for b, q in enumerate(heading.periods)
             if p and q and p.span == q.span and (p.year - q.year) * 12 + p.month - q.month == gap), None,
        )
        for cells in rows if pair else []:
            now, before, stated = _number(cells[pair[0]]), _number(cells[pair[1]]), _number(cells[i])
            if now is None or not before or stated is None or abs(stated) < 3:
                continue
            tested += 1
            wrong += abs((now - before) / abs(before) * 100 - stated) > max(1.5, 0.05 * abs(stated))
    return tested >= 2 and wrong > tested / 2


def _values(line: str) -> int:
    """How many figures a line holds when it holds nothing else but dates. 0 for any other line."""
    rest = line.replace(UNNAMED, "")
    for start, end, _ in reversed(find_periods(rest)):
        rest = rest[:start] + rest[end:]
    words = rest.replace("|", " ").replace(":", " ").split()
    return len(words) if words and all(_CELL.fullmatch(w) and re.search(r"\d", w) for w in words) else 0


def mixed_charts(text: str) -> set[int]:
    """The lines holding a chart's values when it has several series and nothing says which value is whose.

    A chart comes out as its values, then its dates, then a list of names. The order of the names is not that of the values."""
    lines, found = text.split("\n"), set()
    for i, line in enumerate(lines[:-1]):
        dates, names = len(find_periods(line)), lines[i + 1].strip()
        if dates < 2 or not _only_heading(line) or len(names) > 100 or re.search(r"\d", names) or len(re.findall(r"[A-Za-z]{2,}", names)) < 2:
            continue
        top = i
        while top and _values(lines[top - 1]):
            top -= 1
        if sum(_values(v) for v in lines[top:i]) >= 2 * dates:
            found.update(range(top, i))
    return found


def label_columns(text: str) -> str:
    """Rewrites "Margin 11.93 12.66" as "Margin | Q2 FY27: 11.93 | Q2 FY26: 12.66" under a heading that says so.

    A model reading a long row of bare numbers can pick the wrong column, and nothing later could tell.
    """
    lines = text.split("\n")
    out: list[str] = []
    block: list[tuple[int, str, list[str]]] = []  # rows under the current heading: (place in out, label, cells)
    charts: dict[int, tuple[list[str], _Heading | None]] = {}  # values with no name: the cells, and the heading above
    heading: _Heading | None = None
    heading_at = missed = 0
    mixed = mixed_charts(text)

    def finish() -> None:
        nonlocal heading, block
        if heading and block:
            if _contradicted(heading, [cells for _, _, cells in block]):
                out.insert(heading_at, UNCLEAR)
            else:
                for at, label, cells in block:
                    out[at] = " | ".join([*([label] if label else []), *(f"{c}: {v}" for c, v in zip(heading.columns, cells))])
        heading, block = None, []

    i = 0
    while i < len(lines):
        if i in mixed:
            out.append(lines[i] if lines[i].startswith(UNNAMED) else f"{UNNAMED} {lines[i]}")
            i += 1
            continue
        # A heading may run over several lines, each holding nothing but part of it.
        end = i + 1
        if len(find_periods(lines[i])) < 2 and (_only_heading(lines[i])):
            while end < len(lines) and _only_heading(lines[end]) and len(find_periods(" ".join(lines[i:end]))) < 12:
                end += 1
        found = _heading(" ".join(lines[i:end]))
        if found is None and end > i + 1:
            end = i + 1
            found = _heading(lines[i])
        if found is not None:
            finish()
            out += lines[i:end]
            heading_at, missed = len(out), 0
            at = len(out) - (end - i) - 1
            if at in charts:  # the dates of a chart are printed under its values
                cells, above = charts[at]
                if found and found.columns == (above and above.columns):
                    out[at] = " | ".join([UNNAMED, *(f"{c}: {v}" for c, v in zip(found.columns, cells))])
            if found:
                heading = found
            else:
                out.append(UNCLEAR)
            i = end
            continue
        if heading:
            if row := _cells(lines[i], heading):
                if row[0] or _names_the_next(lines, i):
                    block.append((len(out), *row))
                else:
                    charts[len(out)] = (row[1], heading)
                    out.append(f"{UNNAMED} {lines[i]}")
                    i += 1
                    missed = 0
                    continue
                missed = 0
            elif (missed := missed + 1) >= _PATIENCE:
                finish()
        out.append(lines[i])
        i += 1
    finish()
    return "\n".join(out)


# "All amounts in crore", "(₹ in Mn)": the unit of a page, not the name of what stands below it.
_UNIT_NOTE = re.compile(r"\W*(?:(?:all|amounts?|figures?|values?|are|is|in|inr|rs|usd|eur|₹|`|\$|mn|bn|cr|crores?|lakhs?|lacs?|millions?|billions?|thousands?|unless|otherwise|stated)\W*)+", re.IGNORECASE)


def _names_the_next(lines: list[str], i: int) -> bool:
    """Whether the line above bare values is their name, wrapped onto a line of its own."""
    above = lines[i - 1] if i else ""
    return bool(re.search(r"[A-Za-z]{3}", above)) and not _UNIT_NOTE.fullmatch(above) and not find_periods(above) and not re.search(r"\d[\d,.]*\)?%?\s*$", above)


def _only_heading(line: str) -> bool:
    rest = line
    for start, end, _ in reversed(find_periods(line)):
        rest = rest[:start] + rest[end:]
    rest = _FILLER.sub("", _GROWTH.sub("", _ENDED.sub("", rest)))
    return bool(line.strip()) and not rest.strip()
