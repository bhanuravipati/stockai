"""Right number, wrong account: a figure that is on the page, given for the parent alone, for a whole year, or without the year before.

Audits of finance agents find this to be the commonest fault once figures are copied correctly, and that small fixes tied to
the page do less harm than asking for a rewrite: docs/superpowers/research/2026-12-29-document-search.md.
All by code, no AI, and a mark never changes here. Each rule acts only when a page leaves no doubt."""
import re
from dataclasses import dataclass

from sentiment_agent.contract import Answer
from sentiment_agent.sources import SourceRegistry

from .knowledge import _SENTENCE

_LABEL = re.compile(r"Q([1-4])\s?FY\s?'?(?:20)?(\d{2})", re.I)
_CHANGE = re.compile(r"(?:YoY|QoQ|Y-o-Y|Q-o-Q|%?\s?change)(?:\s?\(?%\)?)?", re.I)
_CELL = re.compile(r"[(+\-−–]?\s?(?:₹|Rs\.?)?\s?[+\-−–]?\d[\d,]*(?:\.\d+)?\)?\s?(?:%|pts|pp|bps|x)?|n/?a|[-–—]", re.I)
_UNIT = re.compile(r"(?:₹|\bRs\.?|\bINR)\s?(?:in\s)?\(?(crores?|cr|millions?|mn)\b", re.I)
_BASIS = re.compile(r"\b(consolidated|standalone)\b", re.I)
_MEASURES = {
    "revenue": re.compile(r"(?:revenue|sales|net sales)(?: from operations)?", re.I),
    "total income": re.compile(r"total (?:income|revenue)", re.I),
    "net profit": re.compile(r"(?:net profit|profit after tax|PAT)(?: \(shareholders['’]\))?", re.I),
}
_PARENT = re.compile(r"\bstandalone\b|\bparent(?: company)? alone\b", re.I)
_GROUP = re.compile(r"\bconsolidated\b|\bgroup\b", re.I)
_YEARLY = re.compile(r"\bYoY\b|\by/y\b|\by-o-y\b|\byear[- ](?:on|over)[- ]year\b|\b(?:a|the) year (?:earlier|ago|before)\b|\byear-ago\b", re.I)
_QUARTERLY = re.compile(r"\bQoQ\b|\bq/q\b|\bq-o-q\b|\bquarter[- ](?:on|over)[- ]quarter\b|\bsequential(?:ly)?\b|\b(?:previous|prior|preceding) quarter\b|\bquarter before\b", re.I)
_GROWTH = re.compile(r"\b(?P<what>revenue|sales|total income|net profit|profit after tax|PAT)\b(?P<between>[^.;%\d]{0,40}?)(?P<n>\d[\d,]*(?:\.\d+)?)\s?%", re.I)
_PROFIT = re.compile(r"\b(?:net profit|profit after tax|PAT)\b", re.I)
_DOWN = re.compile(r"\b(?:fell|down|declin\w+|dropp\w+|decreas\w+|lower)\b", re.I)


@dataclass(frozen=True)
class Table:
    """What a results page prints for one quarter and the same quarter a year earlier."""
    page: str
    basis: str
    quarter: str
    unit: str
    rows: dict[str, tuple[str, str]]


def _value(cell: str) -> float:
    figure = float(re.sub(r"[^\d.]", "", cell.replace("Rs.", "")) or 0)
    return -figure if re.match(r"\s*[(\-−–]", cell) else figure


def _key(match: re.Match) -> str:
    return f"Q{match[1]} FY{match[2]}"


def tables(registry: SourceRegistry, name: str) -> list[Table]:
    """Tables of the company's quarter on pages titled with its name: a row of quarters, then a name and as many cells per row."""
    from .guards import _named  # guards calls this module at its end

    company, found = _named(name), []
    for source in registry.all():
        if not company.search(source.title):
            continue
        lines = [line.strip() for line in registry.passage(source.id).split("\n") if line.strip()]
        at = 0
        while at < len(lines):
            end = at
            while end < len(lines) and (_LABEL.fullmatch(lines[end]) or _CHANGE.fullmatch(lines[end])):
                end += 1
            labels = [_key(m) if (m := _LABEL.fullmatch(line)) else "" for line in lines[at:end]]
            before = f"{labels[0][:5]}{int(labels[0][5:]) - 1:02d}" if labels and labels[0] else ""
            above = " ".join(lines[max(0, at - 5) : at]) if before and before in labels else ""
            basis, unit = _BASIS.findall(above), _UNIT.search(above)
            if basis and unit:
                width, row, rows = end - at, end, {}
                while row + width < len(lines) and not _CELL.fullmatch(lines[row]) and all(_CELL.fullmatch(c) for c in lines[row + 1 : row + 1 + width]):
                    cells = lines[row + 1 : row + 1 + width]
                    kind = next((k for k, pattern in _MEASURES.items() if pattern.fullmatch(lines[row])), None)
                    if kind and re.search(r"\d", cells[0]) and re.search(r"\d", cells[labels.index(before)]):
                        rows.setdefault(kind, (cells[0], cells[labels.index(before)]))
                    row += width + 1
                if rows:
                    found.append(Table(source.id, basis[-1].lower(), labels[0], "crore" if unit[1].lower().startswith("cr") else "million", rows))
                    end = row
            at = max(end, at + 1)
    return found


def _quarters(text: str) -> set[str]:
    return {_key(m) for m in _LABEL.finditer(text)}


def _wrong_growth(sentence: str, basis: str, quarters: set[str], given: list[Table]) -> tuple[str, str, Table] | None:
    """A yearly growth no page's table agrees with: the figure, what the table makes it, and the table."""
    if not _YEARLY.search(sentence) or _QUARTERLY.search(sentence):
        return None
    of = [t for t in given if t.basis == basis and t.quarter in quarters]
    for m in _GROWTH.finditer(sentence):
        profit = m["what"].lower() in ("net profit", "profit after tax", "pat")
        said = float(m["n"].replace(",", "")) * (-1 if _DOWN.search(m["between"]) else 1)
        made = [(t, (_value(now) / _value(then) - 1) * 100) for t in of for kind, (now, then) in t.rows.items() if (kind == "net profit") == profit and _value(then) > 0]
        # A page may round, or count other income or minority owners in: only a figure far from all of them is in doubt.
        if made and all(abs(said - real) > max(5, 0.25 * abs(real)) for _, real in made):
            table, real = made[0]
            return m["n"], f"{real:.1f}", table
    return None


@dataclass(frozen=True)
class Fix:
    sentence: str
    better: str
    page: str
    ask: str


def _rows_to_tell(table: Table, told: str) -> list[tuple[str, tuple[str, str]]]:
    """Its revenue and profit, without a profit the answer gives otherwise: one may be before, one after, the share of others."""
    from .guards import _numbers

    said = _numbers(told)
    differs = bool(_PROFIT.search(told)) and not any(abs(n - _value(table.rows["net profit"][0])) <= 0.5 for n in said) if "net profit" in table.rows else False
    return [(k, v) for k, v in table.rows.items() if not (k == "total income" and "revenue" in table.rows) and not (k == "net profit" and differs)]


def group_growth(answer: Answer, registry: SourceRegistry, name: str) -> list[Fix]:
    """The latest quarter against a year earlier: the whole group's, and not a growth another page's own figures contradict."""
    if answer.question_id != "latest_results" or answer.score is None:
        return []
    sentences = _SENTENCE.split(answer.reason.strip())
    if not any(_YEARLY.search(s) for s in sentences):
        return []
    given, quarters, fixes = tables(registry, name), _quarters(answer.reason), []
    has_group = any(_YEARLY.search(s) and (_GROUP.search(s) or not _PARENT.search(s)) for s in sentences)
    for s in sentences:
        parent = bool(_PARENT.search(s))
        if parent == bool(_GROUP.search(s)):
            continue  # it names both, or neither: which figure is whose is not certain
        wrong = _wrong_growth(s, "standalone" if parent else "consolidated", quarters, given)
        elsewhere = " ".join(x for x in sentences if x is not s)
        group = next((t for t in given if t.basis == "consolidated" and t.quarter in quarters), None) if parent and not has_group and _YEARLY.search(s) else None
        if group and _rows_to_tell(group, elsewhere):
            told = [f"{kind} was ₹{now.lstrip('₹ ')} {group.unit} against ₹{then.lstrip('₹ ')} {group.unit} a year earlier" for kind, (now, then) in _rows_to_tell(group, elsewhere)]
            better = f"For the whole group, {', and '.join(told)}."
            why = f", and {wrong[0]}% does not fit the {wrong[1]}% that page [{wrong[2].page}] gives" if wrong else ""
            fixes.append(Fix(s, better if wrong else f"{s} {better}", group.page, f"that growth is of the parent company alone{why}. {better} [{group.page}] Give the whole group's"))
        elif wrong:
            doubt = f"Another page read makes that growth {wrong[1]}%, not {wrong[0]}%, so it is in doubt."
            fixes.append(Fix(s, f"{s} {doubt}", wrong[2].page, f"{doubt} [{wrong[2].page}] Read both pages, and give the one that says what it is measured on"))
    return fixes


_IN_YEAR = re.compile(r"\s*\b(?:in|for|during|over)\s+(?:the full year\s+)?FY\s?'?(?:20)?\d{2}\b", re.I)
_FROM_TO = re.compile(r"\bfrom\s+(?P<a>(?:₹|Rs\.?|INR)?\s?\d[\d,]*(?:\.\d+)?\s?(?:%|crores?|cr)?)\s+to\s+(?P<b>(?:₹|Rs\.?|INR)?\s?\d[\d,]*(?:\.\d+)?\s?(?:%|crores?|cr)?)", re.I)
_NEAR = 350


def quarter_as_year(answer: Answer, registry: SourceRegistry) -> list[Fix]:
    """A change given for a whole year that stands on its page in a list of changes on the quarter before."""
    from .guards import _flat

    fixes = []
    for s in _SENTENCE.split(answer.reason.strip()) if answer.score is not None else []:
        change, year = _FROM_TO.search(s), _IN_YEAR.search(s)
        if not change or not year or not year.start() - change.end() in range(0, 25) or _QUARTERLY.search(s) or _YEARLY.search(s):
            continue
        a, b = (re.sub(r"[^\d.,]", "", change[k]).strip(".,") for k in "ab")
        pattern = re.compile(rf"\bfrom\s+(?:₹|Rs\.?|INR)?\s?{re.escape(a)}\D{{0,12}}\bto\s+(?:₹|Rs\.?|INR)?\s?{re.escape(b)}(?![\d.]*\d)", re.I)
        seen = [(i, _flat(registry.passage(i)), m) for i in answer.source_ids if registry.has(i) for m in [pattern.search(_flat(registry.passage(i)))] if m]
        around = [(i, text[max(0, m.start() - _NEAR) : m.end() + 60]) for i, text, m in seen]
        if around and all(_QUARTERLY.search(t) and not _YEARLY.search(t) for _, t in around):
            better = s[: year.start()] + " from one quarter to the next" + s[year.end() :]
            fixes.append(Fix(s, better, around[0][0], f"{change[0]} is a change on the quarter before, not over the year. The page lists it with quarterly changes [{around[0][0]}]. Say so"))
    return fixes


_BOOK_AT = re.compile(r"\border ?book\b[^.;\d₹]{0,60}(?:as (?:at|on|of) (?:\d{1,2} )?\w+ (?:\d{1,2}, ?)?20\d\d[^.;\d₹]{0,40})?(?:₹|Rs\.?|INR)\s?(?P<n>\d[\d,]*\.\d+)\s*(?:crores?|cr)\b", re.I)
_YEARS = re.compile(r"(?:FY\s?'?\d{2}\s*){1,6}", re.I)
_PLAIN = re.compile(r"\d[\d,]*(?:\.\d+)?%?")


def _columns(page: str) -> list[list[str]]:
    """The runs of bare figures on a page of charts, each with its row of years next to it."""
    runs, run = [], []
    for line in [*(x.strip() for x in page.split("\n")), ""]:
        if _PLAIN.fullmatch(line):
            run.append(line)
            continue
        if len(run) >= 3 and _YEARS.fullmatch(line):
            runs.append(run)
        run = []
    return runs


def year_before(answer: Answer, registry: SourceRegistry) -> Fix | None:
    """The order book a year earlier, from the company's own chart of several years.

    A chart loses its layout as text, so which bar is which year has to be proved: the report's words give the newest bar, and give
    the newest two bars of another chart on that page with their years. Then all are printed newest first."""
    from .guards import _flat

    if answer.question_id != "order_book" or answer.score is None or not re.search(r"order ?book", answer.reason, re.I):
        return None
    if _YEARLY.search(answer.reason):
        return None
    own = [s for s in registry.all() if "#page=" in s.url]
    texts = {s.id: _flat(registry.passage(s.id)) for s in own}
    books = {m["n"] for t in texts.values() for m in _BOOK_AT.finditer(t)}
    for source in own if books else []:
        columns = _columns(registry.passage(source.id))
        for column in columns:
            if column[0] not in books or column[1] in answer.reason:
                continue
            for other in columns:
                if other is column or len(other) != len(column) or "%" in other[0]:
                    continue
                pair = re.compile(rf"(?<![\d.,]){re.escape(other[0])}(?!\d)[^.;\d]{{0,20}}\bin FY\s?'?(?P<now>\d\d)\b[^\d;]{{0,60}}(?<![\d.,]){re.escape(other[1])}(?!\d)[^.;\d]{{0,20}}\bin FY\s?'?(?P<then>\d\d)\b", re.I)
                proof = next((m for t in texts.values() if (m := pair.search(t)) and int(m["now"]) == int(m["then"]) + 1), None)
                if proof:
                    better = f"At the end of FY{proof['now']} the order book was ₹{column[0]} crore, against ₹{column[1]} crore a year earlier."
                    return Fix("", better, source.id, f"the yearly change is missing. {better} [{source.id}] Give it, and weigh it in the score")
    return None


def _fixes(answer: Answer, registry: SourceRegistry, name: str) -> list[Fix]:
    book = year_before(answer, registry)
    return [*group_growth(answer, registry, name), *quarter_as_year(answer, registry), *([book] if book else [])]


def problems(answer: Answer, registry: SourceRegistry, name: str) -> list[str]:
    """What the analyst is asked to correct."""
    return [f"{answer.question_id}: {f.ask}" for f in _fixes(answer, registry, name)]


def fix(answer: Answer, registry: SourceRegistry, name: str) -> Answer:
    """The last word when the analyst did not correct it: only the sentence at fault changes. Safe to repeat."""
    for f in _fixes(answer, registry, name):
        if f.better in answer.reason:
            continue
        reason = answer.reason.replace(f.sentence, f.better, 1) if f.sentence else f"{answer.reason.rstrip()} {f.better}"
        answer = answer.model_copy(update={"reason": reason, "source_ids": list(dict.fromkeys([*answer.source_ids, f.page]))})
    return answer
