"""Reads the documents a person added for a company, checks each is the right one, and splits it into pages an agent can open.

Spec section 9.2. Nothing is searched for: only an annual report is required, and a wrong document is worse than none.
`python -m picks_agent.documents SYMBOL --name "..."` shows what would be read, with rules only and no model.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import sys
from collections import Counter
from datetime import date, datetime, timedelta
from pathlib import Path

from equity_agent.ingestion import local_docs
from equity_agent.ingestion.parser import UnsupportedDocument, _bare, company_names, parse_pdf, read_cover, same_company
from equity_agent.ingestion.tables import read_sheets
from pypdf import PdfReader
from sentiment_agent.sources import SourceRegistry

from . import results_file
from .company import write_json
from .contract import SYMBOL

# Kind: (how many, the name in reasons). lib/picks/document-slots.ts has the same list for the page.
WANTED = {
    "annual_report": (1, "annual report"),
    "transcript": (2, "earnings-call transcript"),
    "presentation": (1, "investor presentation"),
    "shareholding": (1, "shareholding pattern"),
    "results_file": (2, "results file"),
    "other_document": (3, "other document"),
}
REQUIRED = "annual_report"
PAGE_CHARS = 7500  # SourceRegistry keeps only 8,000 of a page
PUBLISH_DAYS = 45  # a quarter's results are out within about this long
ANNUAL_DAYS = 120
_SHAREHOLDING = re.compile(r"share[\s-]*holding\s+pattern", re.I)
_AS_ON = re.compile(r"\bas\s+(?:on|at)\b", re.I)
_PATTERNS = [*local_docs._KINDS, ("shareholding", _SHAREHOLDING)]
# How every call opens. Many transcripts never use the word "transcript".
_CALL_OPENING = ("transcript", re.compile(r"ladies\s+and\s+gentlemen", re.I))
_WRITTEN_DATE = re.compile(rf"\b{local_docs._MONTH}\.?\s+(?:{local_docs._DAY},?\s+)?(20\d\d)\b", re.I)
_NUMBER_DATE = re.compile(r"\b\d{1,2}[-./](\d{1,2})[-./](20\d\d)\b")
TITLE_CHARS = 150
# Measured on nine reports: the right company is named on 4 to 26 of about 24 pages, a wrong one on 1 at most.
PAGES_LOOKED_AT, NAMED_ON_ONE_IN = 24, 8
_JOB_TITLE = re.compile(r"^.*\b(?:chairman|chairperson|director|officer|president|head|C[EF]O)\b(?:\s*\([^)]*\))?[\s,]+", re.I)
MIN_REPORT_PAGES = 40  # shorter is a meeting notice or an extract
# A broker's price call, or a site's warning about its own copy. Not a broker's name: they join real calls.
_NOT_THE_COMPANYS = re.compile(r"\bC\s?M\s?P\b|\btarget\s+price\b|\bAI[\s-]generated\b[^.]{0,60}\b(?:inaccura|error|mistake)", re.I)
# Only the shareholding pattern may be a spreadsheet: people keep it as one.
SHEETS = (".xlsx", ".csv")
TAGGED = ".xml"  # the results file, and only that
_HOLDERS = re.compile(r"\b(?:promoters?|public|share\s*-?holders?|share\s*-?holding|FIIs?|DIIs?|category)\b", re.I)
# Only the accounts have these. A board's report published alone passes every other test.
_ACCOUNTS = re.compile(r"cash\s+flows?\s+(?:from|used\s+in|generated\s+from)\s*(?:/?\s*\(?used in\)?\s*)?operating\s+activities|(?:from|in)\)?\s+operating\s+activities", re.I)
# An Indian company reports in rupees. Its foreign parent, which may share its name, does not.
_IN_RUPEES = re.compile(r"₹|\bINR\b|\bRs\b|\brupees?\b|\bcrores?\b|\blakhs?\b", re.I)
_FOREIGN = {
    "euros": re.compile(r"€|\bEUR\b|\beuros?\b", re.I), "dollars": re.compile(r"\$|\bUSD\b|\bdollars?\b", re.I), "pounds": re.compile(r"£|\bGBP\b", re.I),
    "yen": re.compile(r"¥|\bJPY\b|\byen\b", re.I), "Swiss francs": re.compile(r"\bCHF\b"), "won": re.compile(r"₩|\bKRW\b"), "kronor": re.compile(r"\bSEK\b"),
}
NO_ACCOUNTS = "It comes without the accounts"
REPO = Path(__file__).resolve().parents[3]
CACHE = Path(__file__).resolve().parents[1] / "cache"
UPLOADS = Path(__file__).resolve().parents[1] / "uploads"


def _quarter(day: date) -> tuple[int, int]:
    """(financial year's last two digits, quarter) of the day. The Indian year runs April to March."""
    return (day.year + (day.month > 3)) % 100, (day.month - 4) % 12 // 3 + 1


def latest_quarter(today: date) -> tuple[int, int]:
    """The last quarter whose results should be out by now."""
    year, quarter = _quarter(today - timedelta(days=PUBLISH_DAYS))
    return (year, quarter - 1) if quarter > 1 else (year - 1, 4)


def _latest_year(today: date) -> int:
    year, quarter = _quarter(today - timedelta(days=ANNUAL_DAYS))
    return year - 1


def _period_problem(kind: str, period: str, today: date) -> str | None:
    order = local_docs._order(period)
    if order < 0:
        return None if kind == "other_document" else "its date could not be read"
    if kind == "annual_report":
        return None if (order - 1) // 4 >= _latest_year(today) - 1 else f"it is for {period}, too old"
    year, quarter = latest_quarter(today)
    latest, back = year * 4 + quarter, 1 if kind == "shareholding" else 5 if kind == "results_file" else 3  # last year's quarter is wanted too
    return None if latest - back <= order <= latest + 1 else f"it is for {period}, not a recent quarter"


def _first_kind(text: str) -> str:
    """The kind named first: a document names itself before it mentions others."""
    hits = [(match.start(), kind) for kind, pattern in [*_PATTERNS, _CALL_OPENING] if (match := pattern.search(text))]
    return min(hits)[1] if hits else "other"


def _is_company(cover: str, symbol: str, name: str) -> bool:
    if local_docs._belongs(cover, symbol, name):
        return True
    # Spoken text may write the name loosely, or after a job title. That will do only if no other company is named in full.
    others = [n for n in company_names(cover) if not local_docs._EXCHANGE.search(n) and not same_company(_JOB_TITLE.sub("", n), name)]
    return not others and _says(cover, name)


def _says(text: str, name: str) -> bool:
    """Whether a text names the company, and not only a sister whose longer name begins with its own."""
    ours, said = _bare(name), f" {_bare(text)} "
    for sister in {n for n in map(_bare, company_names(text)) if n.startswith(f"{ours} ")}:
        said = said.replace(f" {sister} ", " ")
    return f" {ours} " in said


def _look_inside(path: Path) -> list[str]:
    """The text of pages spread through a file: a long report is not read whole just to refuse it."""
    pages = PdfReader(path).pages
    step = max(1, len(pages) // PAGES_LOOKED_AT)
    texts = []
    for n in range(step // 2, len(pages), step):
        try:
            texts.append(pages[n].extract_text() or "")
        except Exception:  # noqa: BLE001 — one damaged page says nothing of the others
            continue
    return texts


def _is_its_report(inside: list[str], cover: str, symbol: str, name: str) -> bool:
    """An annual report names its own company all through. A cover may show only a picture, or name the company as a customer or a bank."""
    ours = sum(_says(text, name) for text in inside)
    if ours < max(1, len(inside) / NAMED_ON_ONE_IN):
        return False
    others = Counter(_bare(n) for text in inside for n in {_JOB_TITLE.sub("", n) for n in company_names(text)} if not local_docs._EXCHANGE.search(n))
    others = [count for n, count in others.items() if not f" {_bare(name)}".endswith(f" {n}")]  # "Industries Limited" is the end of its own name
    return local_docs._belongs(cover, symbol, name) or ours >= max(others, default=0)


def _foreign_money(inside: list[str]) -> str | None:
    """The currency of a report that is not in rupees, or None. Rupees on even a few pages settle it: exporters name dollars all through."""
    few = max(2, len(inside) / NAMED_ON_ONE_IN)
    counts = {money: sum(bool(p.search(text)) for text in inside) for money, p in _FOREIGN.items()}
    most = max(counts, key=counts.get)
    return most if counts[most] >= few and sum(bool(_IN_RUPEES.search(text)) for text in inside) < few else None


def _parents(money: str) -> str:
    return f"Its figures are in {money}, not rupees, so it looks like the report of a foreign parent."


def _year_inside(inside: list[str]) -> str:
    """The year most pages give, for a report whose cover has none."""
    years = Counter(p for text in inside if (p := _period(text, "annual_report")) != local_docs.UNKNOWN_PERIOD)
    year, count = max(years.items(), key=lambda y: y[1], default=(local_docs.UNKNOWN_PERIOD, 0))
    return year if count >= max(2, len(inside) / NAMED_ON_ONE_IN) else local_docs.UNKNOWN_PERIOD


def _period(cover: str, kind: str) -> str:
    text = _AS_ON.sub("ended", re.sub(r"\s+", " ", cover))
    if kind == "annual_report":
        return local_docs._period(text, kind)
    if quarter := local_docs._find_quarter(text):
        return quarter
    written, number = _WRITTEN_DATE.search(text), _NUMBER_DATE.search(text)
    if written:
        month, year = local_docs._MONTHS[written.group(1)[:3].lower()], int(written.group(2))
    elif number and 1 <= int(number.group(1)) <= 12:
        month, year = int(number.group(1)), int(number.group(2))
    else:
        return local_docs._find_year(text) or local_docs.UNKNOWN_PERIOD
    if kind in ("shareholding", "other_document"):  # dated by the quarter it describes, or came out in
        return local_docs._quarter_of(month, year)
    before = year * 12 + month - 1 - 3  # a call or a deck comes out in the quarter after the one it is about
    return local_docs._quarter_of(before % 12 + 1, before // 12)


def _chunks(text: str, size: int) -> list[str]:
    """Cut at line ends where possible."""
    parts = []
    while len(text) > size:
        cut = text.rfind("\n", 0, size)
        cut = cut if cut > size // 2 else size
        parts.append(text[:cut])
        text = text[cut:].lstrip("\n")
    return [*parts, text]


def _sheet_pages(path: Path) -> dict[int, str]:
    """Each sheet with something in it as one page, a line for each row."""

    def cell(value) -> str:
        return value.strftime("%d-%m-%Y") if isinstance(value, date | datetime) else "" if value is None else str(value).strip()

    try:
        sheets = read_sheets(path.read_bytes(), path.suffix.lower())
    except Exception as error:
        raise UnsupportedDocument("it is damaged or not a spreadsheet") from error
    texts = ["\n".join(" | ".join(cells) for row in rows if any(cells := [cell(c) for c in row])) for rows in sheets.values()]
    if not (kept := [text for text in texts if text]):
        raise UnsupportedDocument("it has nothing in it")
    return dict(enumerate(kept, 1))


def _check_sheet(path: Path, symbol: str, name: str, today: date) -> tuple[str, str, str, int]:
    """(status, reason, period, pages) of an added spreadsheet of shareholders."""
    pages = _sheet_pages(path)
    text = "\n".join(pages.values())
    holders = _HOLDERS.search(text)
    if not holders:
        return "wrong_kind", "This does not look like a shareholding pattern: it names no promoters or public holders.", "", 0
    # A big holder is often a company too, so only a name above the list can be another company's.
    top = text[: holders.start()].rsplit("\n", 1)[0] if "\n" in text[: holders.start()] else text.split("\n", 1)[0]
    belongs = _is_company(text, symbol, name)
    named = [n for n in company_names(top) if not local_docs._EXCHANGE.search(n) and not _HOLDERS.search(n)]
    if named and not belongs:
        return "wrong_company", f"It names {named[0][:80]}, not {name}.", "", 0
    # A sheet often lists many quarters; it is as new as its newest one.
    dates = [(int(m.group(2)), local_docs._MONTHS[m.group(1)[:3].lower()]) for m in _WRITTEN_DATE.finditer(text)]
    dates += [(int(m.group(2)), int(m.group(1))) for m in _NUMBER_DATE.finditer(text) if 1 <= int(m.group(1)) <= 12]
    past = [d for d in dates if d <= (today.year, today.month)]
    period = local_docs._quarter_of(max(past)[1], max(past)[0]) if past else local_docs.UNKNOWN_PERIOD
    notes = [] if belongs else ["it does not name the company, so please make sure it is the right one"]
    if problem := _period_problem("shareholding", period, today):
        notes.append(problem)
    return "used", "You added it." + (f" Note: {'; '.join(notes)}." if notes else ""), period, len(pages)


def _check_results(path: Path, symbol: str, name: str, today: date) -> tuple[str, str, str]:
    """(status, reason, period) of an added results file."""
    got = results_file.read(path.read_bytes())
    known = got.symbol == symbol or (bool(got.company) and _is_company(got.company, symbol, name))
    if not known and (got.company or got.symbol):
        return "wrong_company", f"It names {(got.company or got.symbol)[:80]}, not {name}.", ""
    notes = [] if known else ["it does not name the company, so please make sure it is the right one"]
    if got.basis == "standalone":
        notes.append("it is of the parent company alone. If the company also files consolidated results, add that file instead")
    if problem := _period_problem("results_file", got.period, today):
        notes.append(problem)
    return "used", "You added it." + (f" Note: {'; '.join(notes)}." if notes else ""), got.period


def _read_pages(path: Path, name: str, cache: Path) -> dict[int, tuple[str, str | None]]:
    """The text of each page, and whether its accounts are consolidated or standalone. Kept, because a long report takes minutes to read."""
    if path.suffix.lower() in SHEETS:
        return {page: (text, None) for page, text in _sheet_pages(path).items()}
    data = path.read_bytes()
    kept = cache / "pages" / f"{hashlib.sha256(name.encode() + data).hexdigest()[:24]}-4.json"
    if kept.exists():
        return {int(page): (text, basis) for page, (text, basis) in json.loads(kept.read_text(encoding="utf-8")).items()}
    pages: dict[int, list] = {}
    for section in parse_pdf(data, name):
        pages.setdefault(section.page, []).append(section)
    joined = {}
    for page, sections in sorted(pages.items()):
        bases = {s.basis for s in sections if s.basis}
        joined[page] = ("\n".join(s.text.strip() for s in sections), bases.pop() if len(bases) == 1 else None)
    write_json(kept, joined)
    return joined


def _save_pages(pages: dict[int, tuple[str, str | None]], title: str, period: str, address: str, folder: Path, registry: SourceRegistry) -> list[str]:
    """The ids of the pages, which an agent can now search, open and cite."""
    title = title[:TITLE_CHARS]
    folder.mkdir(parents=True, exist_ok=True)
    saved = []
    for page, (text, basis) in pages.items():
        name = f"{title}, {period}, page {page}" + (f" ({basis} accounts)" if basis else "")
        heading = f"# {name}\n\n"
        for part, body in enumerate(_chunks(text, PAGE_CHARS - len(heading) - 1), 1):
            source = registry.add(f"{address}#page={page}" + (f"&part={part}" if part > 1 else ""), name)
            (folder / f"p{page:03d}{'' if part == 1 else f'-{part}'}.md").write_text(heading + body + "\n", encoding="utf-8")
            registry.add_passage(source, body)
            registry.mark_read(source)
            saved.append(source)
    return saved


def check_upload(path: Path, title: str, kind: str, symbol: str, name: str, today: date) -> dict:
    """A file the person added. They chose it, so only a sign that it is wrong refuses it, not a missing proof."""

    def result(status: str, reason: str, period: str | None = None, pages: int = 0) -> dict:
        return {"kind": kind, "title": title[:TITLE_CHARS], "period": period, "status": status, "reason": reason, "url": None, "pages": pages}

    if (path.suffix.lower() == TAGGED) != (kind == "results_file"):
        return result("wrong_kind", "Only the results file can be an XML file. Add it there." if kind != "results_file" else "Add the XBRL file (.xml) of the results here.")
    if kind == "results_file":
        try:
            status, reason, period = _check_results(path, symbol, name, today)
        except results_file.NotResults as error:
            return result("unreadable", f"This file could not be used: {error}.")
        return result(status, reason, period or None, 1 if status == "used" else 0)
    if path.suffix.lower() in SHEETS:
        if kind != "shareholding":
            return result("wrong_kind", "Only the shareholding pattern can be an Excel file. Add this one as a PDF.")
        try:
            status, reason, period, pages = _check_sheet(path, symbol, name, today)
        except UnsupportedDocument as error:
            return result("unreadable", f"This file could not be read: {error}.")
        return result(status, reason, period or None, pages)
    try:
        cover = read_cover(path)
        pages = len(PdfReader(path).pages)
    except Exception as error:  # noqa: BLE001 — a damaged file is an answer, not a crash
        return result("unreadable", f"This file could not be read: {str(error).removeprefix(f'{path.name}: ')[:150]}.")
    if _NOT_THE_COMPANYS.search(cover):
        return result("wrong_kind", "It was made by someone else, such as a broker or an AI tool, not the company.")
    named = [n for n in company_names(cover) if not local_docs._EXCHANGE.search(n)]
    inside = _look_inside(path) if kind == "annual_report" else []  # its cover may be only a picture
    belongs = _is_company(cover, symbol, name) or (bool(inside) and _is_its_report(inside, cover, symbol, name))
    if named and not belongs:
        return result("wrong_company", f"Its opening pages name {named[0][:80]}, not {name}.")
    shown = _first_kind(cover)
    if kind != "other_document" and shown in WANTED and shown != kind:  # another paper may well mention these
        return result("wrong_kind", f"This looks like the {WANTED[shown][1]}. Add it there instead.")
    if inside and (money := _foreign_money(inside)):
        return result("wrong_company", _parents(money))
    period = _period(cover, kind)
    if inside and period == local_docs.UNKNOWN_PERIOD:
        period = _year_inside(inside)
    notes = [] if belongs else ["it does not name the company, so please make sure it is the right one"]
    if problem := _period_problem(kind, period, today):
        notes.append(problem)
    if kind == "annual_report" and pages < MIN_REPORT_PAGES:
        notes.append(f"it has only {pages} pages, so it may be a meeting notice or an extract")
    return result("used", "You added it." + (f" Note: {'; '.join(notes)}." if notes else ""), period, pages)


def find(symbol: str, name: str, today: date, out: Path, cache: Path, user_docs: Path, registry: SourceRegistry, uploads: Path | None = None) -> dict:
    """What the person added for this company. Pages are written under `out`/docs, and `out`/pages.json says which
    kind of document each page id belongs to. `missing` lists the kinds with nothing usable."""
    shutil.rmtree(out / "docs", ignore_errors=True)  # pages of an earlier reading
    documents: list[dict] = []
    used = dict.fromkeys(WANTED, 0)
    page_kinds: dict[str, str] = {}

    def record(kind, title, period, status, reason, pages=0):
        documents.append({"kind": kind, "title": title[:TITLE_CHARS], "period": period, "status": status, "reason": reason, "url": None, "pages": pages})

    def use(kind, path, period, address, reason, others=()):
        title = path.name
        if kind == "results_file":
            got = results_file.read(path.read_bytes())
            title, pages = f"{name}, results filed with the exchange", {1: (results_file.page(got, [results_file.read(p.read_bytes()) for p in others]), got.basis)}
        else:
            pages = _read_pages(path, name, cache)
        if kind == "annual_report" and not any(_ACCOUNTS.search(text) for text, _ in pages.values()):
            reason += f" {NO_ACCOUNTS}, so cash flow and the audit may stay open."
        folder = out / "docs" / (kind if not used[kind] else f"{kind}_{used[kind] + 1}")
        ids = _save_pages(pages, title, period, address, folder, registry)
        page_kinds.update(dict.fromkeys(ids, kind))
        used[kind] += 1
        record(kind, path.name, period, "used", reason, len(ids))

    for kind, (count, _) in WANTED.items():
        kinds = (".pdf", *SHEETS) if kind == "shareholding" else (TAGGED,) if kind == "results_file" else (".pdf",)
        added = [p for p in (uploads / symbol / kind).glob("*") if p.suffix.lower() in kinds] if uploads else []
        added = sorted(added, key=lambda p: -p.stat().st_mtime)[:count]
        looked = {path: check_upload(path, path.name, kind, symbol, name, today) for path in added}
        for path, checked in looked.items():
            if checked["status"] != "used":
                documents.append(checked)
                continue
            try:
                use(kind, path, checked["period"], f"file:{kind}/{path.name}", checked["reason"], [p for p in added if p != path and looked[p]["status"] == "used"] if kind == "results_file" else ())
            except Exception as error:  # noqa: BLE001 — one bad file must not hide the others
                record(kind, path.name, None, "unreadable", f"Your file could not be read: {str(error)[:150]}")

    for doc in local_docs.find_documents(user_docs, symbol, name)[0]:
        if doc.kind in WANTED and doc.path.suffix.lower() == ".pdf" and used[doc.kind] < WANTED[doc.kind][0]:
            try:
                use(doc.kind, doc.path, doc.period, f"file:{doc.path.name}", "Your own file.")
            except UnsupportedDocument as error:
                record(doc.kind, doc.path.name, doc.period, "unreadable", f"Your own file could not be read: {error}")

    write_json(out / "pages.json", page_kinds)
    return {"symbol": symbol, "name": name, "documents": documents, "missing": [kind for kind in WANTED if not used[kind]]}


def user_folder() -> Path:
    return Path(os.environ.get("PICKS_DOCS_DIR") or REPO / "research_spec" / "stock_doc")


def uploads_folder() -> Path:
    return Path(os.environ.get("PICKS_UPLOADS_DIR") or UPLOADS)


def main(argv: list[str]) -> int:
    try:
        if argv:
            parser = argparse.ArgumentParser(prog="python -m picks_agent documents")
            parser.add_argument("symbol")
            parser.add_argument("--name", required=True, help='the full company name, such as "Infosys Limited"')
            args = parser.parse_args(argv)
            symbol = args.symbol.upper()
            if not SYMBOL.fullmatch(symbol) or ".." in symbol:
                raise ValueError(f"not a symbol: {symbol!r}")
            answer = find(symbol, args.name, date.today(), CACHE / "company" / symbol, CACHE / "documents", user_folder(), SourceRegistry(), uploads=uploads_folder())
        else:
            data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
            added = data["check"]
            if added["kind"] not in WANTED:
                raise ValueError(f"not a kind of document: {added['kind']!r}")
            answer = check_upload(Path(added["path"]), added["title"], added["kind"], data["symbol"], data["name"], date.fromisoformat(data["today"]))
        sys.stdout.buffer.write(json.dumps(answer, ensure_ascii=False).encode("utf-8"))
        return 0
    except Exception as error:  # noqa: BLE001 — one plain line for the web app
        print(f"The document could not be checked: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
