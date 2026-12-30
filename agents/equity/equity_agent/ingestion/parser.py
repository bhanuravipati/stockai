"""Splits any company document into sections that can be searched and cited one at a time."""
import io
import math
import re
import statistics
import zipfile
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path
from typing import Literal, TypeVar

import docx
import pypdf
from docx.table import Table as DocxTable
from pypdf.errors import LimitReachedError

from .charts import Word, charts
from .periods import label_columns
from .tables import Table, declares_unit, money_unit, parse_workbook, read_sheets

__all__ = ["NoTextLayer", "ParsedDoc", "Section", "UnsupportedDocument", "parse_document", "parse_docx", "parse_pdf", "parse_text", "parse_workbook"]

PARSER_VERSION = 6  # raise it when the output changes, so kept results are not reused
MAX_CHARS = 12_000
Basis = Literal["consolidated", "standalone"]
T = TypeVar("T")


class UnsupportedDocument(ValueError):
    """This file cannot be read; the message names it and says why."""


class NoTextLayer(UnsupportedDocument):
    """A scanned PDF: pictures of pages, with no text to read."""


@dataclass(frozen=True)
class Section:
    section_id: str
    title: str
    text: str
    page: int
    unit: str | None = None
    basis: Basis | None = None
    entity: str | None = None  # another company the page is about; None means the document's own company


@dataclass
class ParsedDoc:
    sections: list[Section] = field(default_factory=list)
    tables: dict[str, Table] = field(default_factory=dict)
    cover: str = ""  # the opening text, for telling whose document this is
    slides: bool = False


# ---- company names ----

_LEGAL = r"(?:Limited|LIMITED|Ltd\.?|LTD\.?|PLC|Plc|LLP)"
_TOKEN = r"[A-Z(][\w&.,'()\-]*"
_COMPANY = re.compile(rf"(?<!\w)({_TOKEN}\s+(?:(?:{_TOKEN}|&|and|of\s+India)\s+){{0,7}}?{_LEGAL})")


def _unprefixed(name: str) -> str:
    """A signature block reads "For Alpha Industries Limited"; the company is the rest."""
    return re.sub(r"^(?:For|To|By|From|The|M/s\.?)\s+", "", name)


def company_names(text: str) -> list[str]:
    """Every company named in full, such as "Alpha Industries Limited", in reading order."""
    lines = (re.sub(r"\s+", " ", line) for line in text.split("\n"))
    return [_unprefixed(m.group(1)) for line in lines for m in _COMPANY.finditer(line)]


def same_company(a: str, b: str) -> bool:
    return _bare(a) == _bare(b)


def _bare(name: str) -> str:
    words = re.sub(r"[^a-z0-9& ]+", " ", name.lower()).split()
    return " ".join(w for w in words if w not in {"limited", "ltd", "private", "pvt", "plc", "llp", "the", "company", "co"})


def _heading_company(line: str) -> str | None:
    """The company a heading names, when the heading is that name, perhaps with a unit or a run-on capitals label."""
    match = _COMPANY.match(line)
    if not match:
        return None
    rest = line[match.end() :].strip()
    if rest and not (rest.startswith("(") and declares_unit(rest)) and not re.fullmatch(r"[A-Z &]+", rest):
        return None
    name = _unprefixed(match.group(1))
    return name.title() if name.isupper() else name


# ---- PDF ----


@dataclass
class _Leaf:
    """One printed page: a PDF page, or half of a two-page spread."""

    page: int
    side: str
    text: str
    sizes: list[tuple[float, str]]
    number: int | None = None
    charts: list[str] = field(default_factory=list)


@dataclass
class _Fragment:
    x: float
    y: float
    size: float
    text: str

    @property
    def width(self) -> float:
        # Narrower than any real font, so only text that certainly reaches that far counts.
        return 0.4 * self.size * max((len(line.strip()) for line in self.text.split("\n")), default=0)


def _page_text(page: pypdf.PageObject, **options) -> str:
    """Empty for a page of drawing too dense to read, like a scanned page: the other pages still count."""
    try:
        return page.extract_text(**options) or ""
    except LimitReachedError:
        return ""


def _fragments(page: pypdf.PageObject) -> tuple[str, list[_Fragment]]:
    found: list[_Fragment] = []

    def visit(text, cm, tm, _font, size):
        if text:
            scale = math.hypot(tm[0] * cm[0] + tm[1] * cm[2], tm[0] * cm[1] + tm[1] * cm[3])
            found.append(_Fragment(tm[4] * cm[0] + tm[5] * cm[2] + cm[4], tm[4] * cm[1] + tm[5] * cm[3] + cm[5], (size or 1) * (scale or 1), text))

    return _page_text(page, visitor_text=visit), found


_TWICE = re.compile(r"^\s*(.{15,}?)\s+\1\s*$", re.DOTALL)
_PAGE_PAIR = re.compile(r"^\s*(\d{1,4})\s+(\d{1,4})\s*$")


def _both_halves(text: str) -> tuple[str, str] | None:
    """A running line that the PDF drew once across both printed pages."""
    if twice := _TWICE.match(text):
        return twice.group(1), twice.group(1)
    pair = _PAGE_PAIR.match(text)
    return (pair.group(1), pair.group(2)) if pair and int(pair.group(2)) == int(pair.group(1)) + 1 else None


def _crosses(fragments: list[_Fragment], middle: float) -> bool:
    return any(
        f.x < middle - 10 and f.x + f.width > middle + 10 and not _both_halves(f.text) for f in fragments if f.text.strip()
    )


def _halves(fragments: list[_Fragment], middle: float) -> list[tuple[str, list[_Fragment]]]:
    sides: tuple[list[str], list[str]] = ([], [])
    kept: tuple[list[_Fragment], list[_Fragment]] = ([], [])
    current = 0
    for f in fragments:
        if not f.text.strip():  # spacing has no position of its own
            sides[current].append(f.text)
        elif pair := _both_halves(f.text):
            for side, text in enumerate(pair):
                sides[side].append(f"\n{text}\n")
        else:
            side = int(f.x >= middle)
            if side != current:
                sides[side].append("\n")
            current = side
            sides[side].append(f.text)
            kept[side].append(f)
    return [("".join(sides[i]), kept[i]) for i in (0, 1)]


def _leaves(reader: pypdf.PdfReader) -> tuple[list[_Leaf], bool]:
    pages = []
    for number, page in enumerate(reader.pages, 1):
        text, fragments = _fragments(page)
        pages.append((number, text, fragments, float(page.mediabox.width), float(page.mediabox.height)))
    wide = [p for p in pages if p[3] > 1.3 * p[4] and p[1].strip()]
    # Slides are wide too. A report printed as spreads keeps the middle clear on nearly every page; slides do not.
    clear = {p[0] for p in wide if 0.6 < p[3] / 2 / p[4] < 0.85 and not _crosses(p[2], p[3] / 2)}
    spreads = bool(wide) and len(clear) >= 0.7 * len(wide)
    leaves = []
    for number, text, fragments, width, _ in pages:
        parts = _halves(fragments, width / 2) if spreads and number in clear else [(text, fragments)]
        for i, (body, kept) in enumerate(parts):
            sizes = [(round(f.size, 1), f.text.strip()) for f in kept if f.text.strip()]
            leaves.append(_Leaf(number, "ab"[i] if len(parts) == 2 else "", body, sizes, charts=charts(Word(f.x, f.y, f.size, f.text) for f in kept)))
    return leaves, len(wide) > len(pages) / 2 and not spreads


_GLYPH_UNIT = re.compile(r"(?<![A-Za-z0-9])H(?=\s*(?i:(?:in\s+)?(?:mn|million|cr|crore|lakh|lac|bn|billion)s?)\b)")
_GLYPH_AMOUNT = re.compile(r"(?<![A-Za-z0-9])H(?=\s(?![12]\s+(?:FY|20))\d|\d{2,}|\d[.,]\d)")


def _restore_rupee(leaves: list[_Leaf]) -> None:
    """Some fonts map the rupee sign to H. Only a document that also writes "H in millions" is treated that way."""
    if any(_GLYPH_UNIT.search(leaf.text) for leaf in leaves):
        for leaf in leaves:
            leaf.text = _GLYPH_AMOUNT.sub("₹", _GLYPH_UNIT.sub("₹", leaf.text))
            leaf.charts = [_GLYPH_AMOUNT.sub("₹", _GLYPH_UNIT.sub("₹", c)) for c in leaf.charts]


def _lines(text: str) -> list[str]:
    return [line for raw in text.split("\n") if (line := re.sub(r"[ \t\xa0]+", " ", raw).strip())]


def _number_pages(leaves: list[_Leaf]) -> None:
    """Printed page numbers. A number counts only if a page close by carries the matching one; gaps between are filled."""
    printed = [{int(x) for x in _lines(leaf.text) if re.fullmatch(r"\d{1,4}", x)} for leaf in leaves]
    anchors = [
        (i, n)
        for i, numbers in enumerate(printed)
        for n in numbers
        if any(j != 0 and 0 <= i + j < len(leaves) and n + j in printed[i + j] for j in range(-3, 4))
    ]
    # The longest rising run is the report's own numbering; an annexed notice starts again from 1.
    best: list[tuple[int, int]] = []  # (length of the run ending here, previous anchor)
    for a, (i, n) in enumerate(anchors):
        best.append(max(((best[b][0] + 1, b) for b in range(a) if anchors[b][0] < i and anchors[b][1] < n), default=(1, -1)))
    if not best:
        return
    at = max(range(len(best)), key=lambda a: best[a][0])
    run = []
    while at >= 0:
        run.append(anchors[at])
        at = best[at][1]
    run.reverse()
    for (i, n), (next_i, next_n) in zip(run, run[1:] + [(run[-1][0] + 1, run[-1][1] + 1)]):
        for k in range(i, next_i):
            leaves[k].number = min(n + k - i, next_n - 1) if k > i else n


_ENTRY = re.compile(r"^(.*[A-Za-z)].*?)[\s.…]+(\d{1,4})$")


def _chapters(leaves: list[_Leaf]) -> list[tuple[int, str]]:
    """(printed start page, title) from the contents page, if there is one."""
    if not any(leaf.number for leaf in leaves):
        return []
    last = max(leaf.number or 0 for leaf in leaves)
    for leaf in leaves[:15]:
        entries: list[tuple[int, str]] = []
        pending: list[str] = []
        for line in _lines(leaf.text):
            if re.fullmatch(r"\d{1,4}\s*[-–—]\s*\d{1,4}", line):
                pending = []
            elif re.fullmatch(r"\d{1,4}", line):
                if pending:
                    entries.append((int(line), " ".join(pending[-2:])))
                pending = []
            elif entry := _ENTRY.match(line):
                title = entry.group(1).strip()
                if pending and title[0].islower():
                    title = f"{pending[-1]} {title}"
                entries.append((int(entry.group(2)), title))
                pending = []
            else:
                pending.append(line)
        entries = [e for e in entries if e[0] <= last]
        rising = sum(a[0] <= b[0] for a, b in zip(entries, entries[1:]))
        if len(entries) >= 4 and rising >= 0.8 * (len(entries) - 1) and entries[0][0] <= max(12, last // 10):
            return sorted(entries)
    return []


_BASIS_LINE = re.compile(r"^(?:notes\s+)?(?:forming\s+part\s+of\s+)?(?:the\s+)?(standalone|consolidated)\b", re.IGNORECASE)


def _basis(lines: list[str], chapter: str) -> Basis | None:
    found = {m.lower() for line in lines for m in re.findall(r"STANDALONE|CONSOLIDATED", line)}
    found |= {m.group(1).lower() for line in lines[:6] if len(line) <= 60 and (m := _BASIS_LINE.match(line))}
    if not found and (match := _BASIS_LINE.match(chapter)):
        found = {match.group(1).lower()}
    return found.pop() if len(found) == 1 else None  # type: ignore[return-value]


def _entity(lines: list[str], slides: bool, owner: str | None) -> str | None:
    edges = lines[:4] + lines[-3:] if slides else lines[:2]
    named = [c for line in edges if (c := _heading_company(line))]
    named += [c for line in lines if declares_unit(line) and (c := _heading_company(line))]
    others = list(dict.fromkeys(c for c in named if not (owner and same_company(c, owner))))
    return "; ".join(others) or None


def _heading(leaf: _Leaf, lines: list[str], slides: bool, common: set[str]) -> str:
    readable = [x for x in lines if re.search(r"[A-Za-z]{3}", x) and not declares_unit(x)]
    if distinct := [x for x in readable if x not in common]:
        readable = distinct
    if not slides and leaf.sizes:
        body = statistics.median(size for size, text in leaf.sizes for _ in range(len(text)))
        kept = set(readable)
        for size, text in leaf.sizes:
            line = re.sub(r"\s+", " ", text)
            if size >= 1.3 * body and line in kept and 4 <= len(line) <= 90 and re.search(r"[A-Za-z]{3}", line):
                return line
    return (readable or lines or ["Untitled"])[0][:90]


def _split(text: str) -> list[str]:
    """Pieces under the limit, broken at line ends where possible."""
    pieces, current = [], ""
    for line in text.split("\n"):
        while len(line) > MAX_CHARS:
            pieces.append(line[:MAX_CHARS])
            line = line[MAX_CHARS:]
        if current and len(current) + len(line) + 1 > MAX_CHARS:
            pieces.append(current)
            current = line
        else:
            current = f"{current}\n{line}" if current else line
    return [p for p in [*pieces, current] if p.strip()]


CHARTS = "[The charts on this page, with each value beside its date]"


def _sections(section_id: str, title: str, text: str, charts: list[str] | None = None, **about) -> list[Section]:
    pieces = _split("\n".join([label_columns(text), *([CHARTS, *charts] if charts else [])]))
    return [
        Section(section_id if i == 1 else f"{section_id}-{i}", title if i == 1 else f"{title} (part {i})", piece, **about)
        for i, piece in enumerate(pieces, 1)
    ]


def _open_pdf(data: bytes) -> pypdf.PdfReader:
    reader = pypdf.PdfReader(io.BytesIO(data))
    if reader.is_encrypted and not reader.decrypt(""):
        raise UnsupportedDocument("it is protected by a password")
    return reader


def _read_pdf(data: bytes, company: str | None) -> ParsedDoc:
    reader = _open_pdf(data)
    leaves, slides = _leaves(reader)
    if sum(len(leaf.text.strip()) for leaf in leaves) < 15 * max(len(leaves), 1):
        raise NoTextLayer("it is a scan with no readable text")
    cover = "\n".join(leaf.text for leaf in leaves if leaf.page <= 3)
    _restore_rupee(leaves)
    _number_pages(leaves)
    chapters = [] if slides else _chapters(leaves)

    all_lines = [_lines(leaf.text) for leaf in leaves]
    names = Counter(name for lines in all_lines for line in lines if len(line) < 200 for name in company_names(line))
    owner = company or (names.most_common(1)[0][0] if names else None)
    seen = Counter(line for lines in all_lines for line in set(lines))
    running = {line for line, n in seen.items() if len(leaves) >= 4 and n > len(leaves) / 2 and not declares_unit(line)}

    # Titles such as "Notes" or a chapter name on every page say nothing about one page. Slides do repeat real titles.
    common = set() if slides else {line for line, n in seen.items() if n >= max(4, 0.02 * len(leaves))}

    def is_running(line: str) -> bool:
        return line in running or re.sub(r"\s+\d{1,4}$", "", line) in running

    sections: list[Section] = []
    for leaf, lines in zip(leaves, all_lines):
        chapter = next((t for start, t in reversed(chapters) if leaf.number is not None and start <= leaf.number), "")
        kept = [x for x in lines if not is_running(x) and x != str(leaf.number)]
        if not kept:
            continue
        heading = _heading(leaf, kept, slides, common)
        title = heading if not chapter or heading.lower().startswith(chapter.lower()) else f"{chapter}: {heading}"
        text = "\n".join(kept)
        sections += _sections(
            f"p{leaf.page}{leaf.side}", title, text, leaf.charts,
            page=leaf.page, unit=money_unit(text), basis=_basis(lines, chapter), entity=_entity(kept, slides, owner),
        )
    return ParsedDoc(sections=sections, cover=cover, slides=slides)


def parse_pdf(data: bytes, company: str | None = None) -> list[Section]:
    return _read_pdf(data, company).sections


# ---- Word, text and web pages ----


def _from_headings(blocks: list[tuple[str, bool]]) -> list[Section]:
    """Sections from (text, is_heading) blocks in reading order."""
    groups: list[tuple[str, list[str]]] = []
    for text, is_heading in blocks:
        if is_heading:
            groups.append((text, []))
        else:
            if not groups:
                groups.append((text.split("\n")[0][:90], []))
            groups[-1][1].append(text)
    sections: list[Section] = []
    for n, (title, body) in enumerate(((t, b) for t, b in groups if b), 1):
        text = "\n".join(body)
        sections += _sections(f"s{n}", title, text, page=1, unit=money_unit(text), basis=_basis([title], ""))
    return sections


def parse_docx(data: bytes) -> list[Section]:
    blocks: list[tuple[str, bool]] = []
    for item in docx.Document(io.BytesIO(data)).iter_inner_content():
        if isinstance(item, DocxTable):
            blocks.append(("\n".join(" | ".join(c.text.strip() for c in row.cells) for row in item.rows), False))
        elif item.text.strip():
            blocks.append((item.text.strip(), (item.style.name or "").startswith(("Heading", "Title"))))
    return _from_headings(blocks)


class _Html(HTMLParser):
    HIDDEN = {"script", "style", "noscript", "template"}
    BLOCK = {"p", "div", "li", "tr", "br", "section", "article", "table", "ul", "ol"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.blocks: list[tuple[str, bool]] = []
        self._text = ""
        self._hidden = 0

    def flush(self, heading: bool = False) -> None:
        if text := re.sub(r"\s+", " ", self._text).strip():
            self.blocks.append((text, heading))
        self._text = ""

    def handle_starttag(self, tag, _attrs):
        self._hidden += tag in self.HIDDEN
        if tag in self.BLOCK or re.fullmatch(r"h[1-6]", tag):
            self.flush()
        elif tag in ("td", "th") and self._text.strip():
            self._text += " | "

    def handle_endtag(self, tag):
        self._hidden = max(0, self._hidden - (tag in self.HIDDEN))
        if tag in self.BLOCK or re.fullmatch(r"h[1-6]", tag):
            self.flush(heading=tag.startswith("h") and tag != "hr")

    def handle_data(self, data):
        if not self._hidden:
            self._text += data


def _decode(data: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-16") if data[:2] in (b"\xff\xfe", b"\xfe\xff") else ("utf-8-sig",):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    if b"\0" in data:
        raise UnsupportedDocument("it is not a text, PDF, Word, Excel or CSV file")
    return data.decode("cp1252", errors="replace")


def parse_text(data: bytes) -> list[Section]:
    text = _decode(data)
    if re.search(r"<(?:html|body|!doctype html)\b", text[:2000], re.IGNORECASE):
        page = _Html()
        page.feed(text)
        page.flush()
        return _from_headings(page.blocks)
    blocks: list[tuple[str, bool]] = []
    for line in _lines(text):
        heading = re.match(r"#{1,6}\s+(.+)", line)
        blocks.append((heading.group(1).strip("# "), True) if heading else (line, False))
    return _from_headings(blocks)


# ---- any file ----


def _opening(data: bytes) -> str | None:
    """The first pages of a PDF, without reading the rest of it. None for any other file."""
    if data.lstrip()[:5] != b"%PDF-":
        return None
    text = "\n".join(_page_text(page) for page in _open_pdf(data).pages[:3])
    if not text.strip():
        raise NoTextLayer("it is a scan with no readable text")
    return text


def _read(data: bytes, suffix: str, company: str | None) -> ParsedDoc:
    if data.lstrip()[:5] == b"%PDF-":
        return _read_pdf(data, company)
    if data[:4] == b"\xd0\xcf\x11\xe0":
        raise UnsupportedDocument("it is an older Office format; save it as .xlsx, .docx or PDF")
    if data[:2] == b"PK":
        names = zipfile.ZipFile(io.BytesIO(data)).namelist()
        if any(n.startswith("word/") for n in names):
            sections = parse_docx(data)
            return ParsedDoc(sections=sections, cover="\n".join(f"{s.title}\n{s.text}" for s in sections[:3])[:8000])
        if not any(n.startswith("xl/") for n in names):
            raise UnsupportedDocument("it is not a text, PDF, Word, Excel or CSV file")
        suffix = ".xlsx"
    if suffix in (".csv", ".xlsx"):
        rows = [r for sheet in read_sheets(data, suffix).values() for r in sheet[:15]]
        cover = "\n".join(" ".join(str(c) for c in r if c is not None) for r in rows)
        return ParsedDoc(tables=parse_workbook(data, suffix), cover=cover)
    sections = parse_text(data)
    return ParsedDoc(sections=sections, cover="\n".join(f"{s.title}\n{s.text}" for s in sections[:3])[:8000])


def _named(path: Path, work: Callable[[], T]) -> T:
    """Any failure becomes UnsupportedDocument with the file named: a damaged file must not stop the run."""
    try:
        return work()
    except UnsupportedDocument as error:
        raise type(error)(f"{path.name}: {error}") from error
    except Exception as error:
        raise UnsupportedDocument(f"{path.name}: the file is damaged or not in a known format ({type(error).__name__})") from error


def parse_document(path: Path, company: str | None = None) -> ParsedDoc:
    """Picks the parser from the file's content, not its name."""

    def work() -> ParsedDoc:
        parsed = _read(path.read_bytes(), path.suffix.lower(), company)
        if not parsed.sections and not parsed.tables:
            raise UnsupportedDocument("nothing readable was found in it")
        return parsed

    return _named(path, work)


def read_cover(path: Path) -> str:
    """The opening text, quickly: enough to tell whose document it is, what it is and its date."""

    def work() -> str:
        data = path.read_bytes()
        opening = _opening(data)
        return _read(data, path.suffix.lower(), None).cover if opening is None else opening

    return _named(path, work)
