"""Finding the figures in a text or a cited section, with their unit and period, and telling when two are the same."""
import re
from dataclasses import dataclass, replace
from pathlib import Path

from ..ingestion.manifest import Manifest
from ..ingestion.periods import UNNAMED, Period, find_periods, parse_period
from ..schemas.findings import Citation

TOLERANCE = 0.001
# Each scale in ₹ crore.
CRORES = {"INR": 1e-7, "INR Lakh": 0.01, "INR Mn": 0.1, "INR Cr": 1.0, "INR Bn": 100.0, "INR Lakh Cr": 1e5}
_SCALES = (
    (r"lakh\s+cr(?:ore)?s?|(?:trillion|tn)", "INR Lakh Cr"), (r"crores?|crs?", "INR Cr"), (r"lakhs?|lacs?", "INR Lakh"),
    (r"millions?|mn", "INR Mn"), (r"billions?|bn", "INR Bn"),
)
_UNIT = "|".join(f"(?:{words})" for words, _ in _SCALES)
_FIGURE = re.compile(
    rf"(?<![\w.,/])(?P<money>(?:₹|Rs\.?|INR)\s*)?(?P<foreign>(?:US\$|\$|USD)\s*)?(?P<number>\(?[-+−]?(?:₹\s*)?\d[\d,]*(?:\.\d+)?\)?)"
    rf"(?:\s*(?P<percent>%)|(?P<times>x)\b|\s*(?:INR\s+|Rs\.?\s+)?(?P<scale>{_UNIT})\b)?(?![\w]|\.\d)",
    re.IGNORECASE,
)
_NOT_A_FIGURE = re.compile(r"\s*-?\s*(?:year|yr|month|week|day|quarter|hour)s?\b|\s*-\s*\w", re.IGNORECASE)


@dataclass(frozen=True)
class Figure:
    value: float
    decimals: int
    unit: str | None  # one of CRORES, "%", "x", another unit as written in a table, or None
    start: int = 0
    end: int = 0
    period: Period | None = None
    accounts: frozenset[str] | None = None  # whose accounts the source says these are; None when that does not apply
    named: bool = True  # False for a chart value the file puts no name to
    assumed: bool = False  # the unit is the page's, not written beside the figure


def _blank(text: str, spans) -> str:
    for start, end in spans:
        text = text[:start] + "\0" * (end - start) + text[end:]
    return text


def _figure(match: re.Match) -> Figure:
    digits = re.sub(r"[^\d.]", "", match["number"]).rstrip(".")
    sign = -1 if re.match(r"\(?[-−]|\(.*\)$", match["number"]) else 1
    if match["percent"]:
        unit = "%"
    elif match["times"]:
        unit = "x"
    elif match["foreign"]:
        unit = "foreign"
    elif match["scale"]:
        unit = next(u for words, u in _SCALES if re.fullmatch(words, match["scale"], re.IGNORECASE))
    else:
        unit = "INR" if match["money"] or "₹" in match["number"] else None
    return Figure(sign * float(digits), len(digits.partition(".")[2]), unit, match.start(), match.end())


def figures(text: str) -> list[Figure]:
    """Every figure in a text, but not the numbers inside dates and periods."""
    masked = _blank(text, ((s, e) for s, e, _ in find_periods(text)))
    return [_figure(m) for m in _FIGURE.finditer(masked)]


def claimed_figures(text: str) -> list[Figure]:
    """Figures a reader would rely on. Names such as Stage 3, Nifty 50 or 10-year are not."""
    return [
        f for f in figures(text)
        if (f.unit or abs(f.value) >= 100 or f.decimals) and not (f.unit is None and _NOT_A_FIGURE.match(text, f.end))
    ]


_BREAK = re.compile(r";|,(?!\d)|\.\s|\b(?:vs\.?|versus|against|compared|from|to|than|and|but|while)\b", re.IGNORECASE)
_THEN_PERIOD = re.compile(r"\s*(?:\(|in|at|for|on|during|as\s+(?:of|at|on))?\s*(?:the\s+)?$", re.IGNORECASE)


def stated_period(text: str, figure: Figure, year_end: int) -> Period | None:
    """The period a sentence plainly gives a figure, as in "Q2 FY27 margin 11.9%" or "11.9% in Q2 FY27"."""
    periods = find_periods(text, year_end)
    after = next(((s, p) for s, _, p in periods if s >= figure.end), None)
    if after and _THEN_PERIOD.match(text[figure.end : after[0]]):
        more = next((s for s, _, _ in periods if s > after[0]), None)
        end = next(e for s, e, _ in periods if s == after[0])
        if more and re.fullmatch(r"\s*(?:to|-|–|vs\.?|and|versus|against)\s*", text[end:more], re.IGNORECASE):
            return None  # "(Mar-25 to Mar-26)" covers both figures
        return after[1]
    masked = _blank(text, ((s, e) for s, e, _ in periods))
    start = max((m.end() for m in _BREAK.finditer(masked, 0, figure.start)), default=0)
    before = [(i, s, e, p) for i, (s, e, p) in enumerate(periods) if start <= s and e <= figure.start]
    if not before or figure.start - before[-1][2] > 60:
        return None
    i, s, e, period = before[-1]
    others = figures(text)
    if any(e <= f.start < figure.start for f in others):
        return None  # it belongs to an earlier figure
    if i and not any(periods[i - 1][1] <= f.start < s for f in others):
        return None  # "FY26 and FY25 profits of 100 and 90": which is which is not plain
    return period


# ---- what a cited section holds ----


def _table_period(file_path: str, column: str, year_end: int) -> Period | None:
    period = parse_period(column, year_end)
    if period is None or period.span:
        return period
    name = file_path.rsplit("/", 1)[1]
    if "balance" in name or not ("income" in name or "cash_flow" in name):
        return period
    return Period(period.year, period.month, "Q" if "quarterly" in name else "Y", year_end)


_LABELLED = re.compile(r"^(?P<column>[^:|]{2,40}): (?P<value>\S+)$")


def _label_unit(label: str) -> str | None:
    """The unit a row's own name gives, as in "Gold price (₹)" or "Gold held (Tonnes)", which beats the page's."""
    for inside in reversed(re.findall(r"\(([^()]*)\)", label)):
        if money := re.fullmatch(rf"\s*(?:₹|Rs\.?|INR)\s*(?:in\s+)?(?P<scale>{_UNIT})?\s*", inside, re.IGNORECASE):
            return next((u for words, u in _SCALES if money["scale"] and re.fullmatch(words, money["scale"], re.IGNORECASE)), "INR")
        if re.fullmatch(r"\s*(?:in\s+)?(?:tonnes?|tons?|kgs?|grams?|gms?|nos?\.?|numbers?|units?|days|months|years|times)\s*", inside, re.IGNORECASE):
            return "count"
    return None


def cited_figures(citation: Citation, manifest: Manifest, docs_root: Path, year_end: int) -> list[Figure]:
    """Every figure in the section a citation names, with the unit and period the source gives it."""
    if row := manifest.row(citation, docs_root):
        return [
            Figure(v, 9, row.unit, period=_table_period(citation.file_path, column, year_end))
            for column, v in row.values.items() if v is not None
        ]
    found = manifest.find(citation.file_path, citation.section_id)
    page_unit = found[1].unit if found else None
    out: list[Figure] = []
    for line in manifest.text(citation, docs_root).split("\n"):
        if line.startswith(UNNAMED):
            out += [replace(f, unit=f.unit or page_unit, assumed=f.unit is None, named=False) for f in figures(line[len(UNNAMED) :])]
            continue
        cells = [_LABELLED.match(cell) for cell in line.split(" | ")]
        if any(cells):
            # The row's own label may say its figures are percentages.
            label = line.split(" | ")[0]
            percent = "%" in label
            row_unit = _label_unit(label) or page_unit
            for cell in cells:
                for f in figures(cell["value"]) if cell else []:
                    growth = "%" in cell["column"]
                    unit = f.unit or ("%" if growth or percent else row_unit)
                    out.append(Figure(f.value, f.decimals, unit, period=None if growth else parse_period(cell["column"], year_end), assumed=f.unit is None))
            line = line.split(" | ")[0] if cells[0] is None else ""
        out += [Figure(f.value, f.decimals, f.unit or page_unit, assumed=f.unit is None) for f in figures(line)]
    return out


def same_figure(wanted: Figure, source: Figure, *, rounding: bool) -> bool:
    """`rounding` lets a sentence give 43% for 43.26%. A metric must be within the tolerance."""
    value = source.value
    if wanted.unit in CRORES and source.unit in CRORES:
        value *= CRORES[source.unit] / CRORES[wanted.unit]
    elif wanted.unit in CRORES and not (rounding and source.unit is None):
        return False
    elif wanted.unit in ("%", "x") and source.unit not in (wanted.unit, None) and not source.assumed:
        return False
    elif wanted.unit is None and source.unit in ("%",) and not source.assumed and not rounding:
        return False
    allowed = max(abs(value) * TOLERANCE, 0.5 * 10**-wanted.decimals * 1.0001 if rounding else 0, 1e-9)
    if rounding:  # "fell 34.6%" for -34.57
        return abs(abs(wanted.value) - abs(value)) <= allowed
    # A source may write a fall as a positive figure in words, but a loss is never a profit.
    return abs(wanted.value - value) <= allowed or (wanted.value < 0 < value and abs(wanted.value + value) <= allowed)


def holds_input(value: float, source: Figure) -> bool:
    return abs(abs(value) - abs(source.value)) <= max(abs(source.value) * TOLERANCE, 1e-9)
