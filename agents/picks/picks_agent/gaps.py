"""What a full answer holds and this one leaves out, though the team has read it. By code, no AI.

An analyst is told once (`notes`); what is still missing at the end is filled in the page's own words (`fill`), because being told
was not enough: in 5 of 11 failed answers the fact stood on a page the team had, and never reached the answer.
Spec: docs/superpowers/specs/2026-12-30-fact-sheets-design.md, part 2. Pledges and related parties are in musts.py."""
import re
from datetime import date

from equity_agent.ingestion.tables import money_unit
from sentiment_agent.contract import Answer
from sentiment_agent.health import _numbers
from sentiment_agent.sources import SourceRegistry

from .knowledge import _SENTENCE, CONSOLIDATED
from .musts import _CASH, _PROFIT, _RESULTS
from .overlooked import _DATE, _DENIES, _HOPE, _MONTHS, _SIZE, Seen, _quarter_of, _quarters, _target, _this_year

LINE = 300
MONTHS_BACK = 3  # how old a condition may be and still be called current
_CONDITION = re.compile(r"\brepo\b|\bRBI\b|reserve bank|inflation|\bCPI\b|\bGDP\b|monsoon|\bbudget\b|\ballocation\b|\brupee\b", re.I)
_RATE_NOW = re.compile(r"\b(?:raised|increased|hiked|cut|lowered|reduced|kept|held)\b[^.;]{0,40}\brepo rate\b[^.;]{0,60}\b(?:to|at)\s+\d(?:\.\d+)?\s?(?:%|per ?cent)", re.I)
_GUESS = re.compile(r"\b(?:expects?|expected|could|may|might|would|will|forecasts?|likely|if|further|compared?|comparisons?)\b", re.I)
_UP = re.compile(r"\b(?:elevated|high|higher|rising|record|firm|strong)\s+([a-z]+(?:\s+oil)?)\s+prices\b", re.I)
_DOWN = re.compile(r"\b(?:low|lower|falling|soft|softer|weak|weaker|easing)\s+([a-z]+(?:\s+oil)?)\s+prices\b", re.I)
_FELL, _ROSE = r"(?:fallen|fell|dropped|declined|down)", r"(?:risen|rose|jumped|climbed|gained|surged|up)"
_NOT_GOODS = {"share", "stock", "unit", "market", "selling", "average", "product", "input", "retail", "wholesale"}
_ROW = re.compile(r"^\s*(?:net\s+)?profit\s+(?:after\s+tax|for\s+the\s+(?:year|period))[^|\n]{0,20}\|\s*(FY\d\d):\s*([\d,]+(?:\.\d+)?)\s*\|\s*(FY\d\d):\s*([\d,]+(?:\.\d+)?)\s*$", re.I | re.M)
_WORDS = {"mn": "million", "cr": "crore", "bn": "billion", "lakh": "lakh"}
_OPERATIONS = re.compile(r"\bcash\b[^|\n]{0,40}\boperati", re.I)


def _months(text: str) -> list[int]:
    return [2000 * 12 + int(y) * 12 + _MONTHS.index(m.lower()) for m, y in _DATE.findall(text)]


def _now(today: str) -> int:
    day = date.fromisoformat(today)
    return day.year * 12 + day.month - 1


def _sentences(registry: SourceRegistry):
    """Of web pages only: a yearly report is no news on conditions today."""
    for source in registry.all():
        if "#page=" in source.url:
            continue
        for line in registry.passage(source.id).split("\n"):
            for s in _SENTENCE.split(re.sub(r"\s+", " ", line).strip()):
                if len(s) <= LINE:
                    yield source.id, s


def current_rate(answer: Answer, registry: SourceRegistry, today: str) -> Seen | None:
    """The newest decision on the repo rate, for an answer on India that names no condition at all."""
    if answer.question_id != "india" or answer.score is None or _CONDITION.search(answer.reason):
        return None
    now, found = _now(today), []
    for page, s in _sentences(registry):
        if _RATE_NOW.search(s) and not _GUESS.search(s) and (when := _months(s)) and now - MONTHS_BACK <= max(when) <= now:
            found.append((-max(when), len(s), page, s))
    return Seen(min(found)[3], min(found)[2]) if found else None


def turned(answer: Answer, registry: SourceRegistry, today: str) -> Seen | None:
    """A price the answer calls high or rising, though a page of the last months says it fell; and the other way round."""
    if answer.question_id != "world" or answer.score is None:
        return None
    now, year = _now(today), date.fromisoformat(today).year
    for said, moved in ((_UP, _FELL), (_DOWN, _ROSE)):
        for goods in {g.lower() for g in said.findall(answer.reason)} - _NOT_GOODS:
            change = re.compile(rf"\b{re.escape(goods)}\s+prices\s+(?:(?:have|has|are|is|were)\s+)?{moved}\b[^.;]{{0,40}}?\d+(?:\.\d+)?\s?(?:%|per ?cent)", re.I)
            if change.search(answer.reason):
                continue
            found = []
            for page, s in _sentences(registry):
                years = {int(y) for y in re.findall(r"\b(20\d\d)\b", s)}
                when = _months(s) or _months(registry.passage(page)[:400])
                if change.search(s) and not _GUESS.search(s) and years <= {year, year - 1} and when and now - MONTHS_BACK <= max(when) <= now:
                    found.append((-max(when), len(s), page, s))
            if found:
                return Seen(re.sub(r"^\W*[A-Z][a-z]{2} \d{1,2}, 20\d\d\s*\W\s*", "", min(found)[3]), min(found)[2])
    return None


def target(answer: Answer, registry: SourceRegistry, name: str, today: str) -> Seen | None:
    """A target for this year or later, when the answer on guidance says there is none."""
    if answer.question_id != "guidance" or answer.score is None or not _DENIES.search(answer.reason) or not name:
        return None
    if any(_HOPE.search(s) and _SIZE.search(s) and not re.search(r"\b(?:no|not)\b", s) for s in _SENTENCE.split(answer.reason)):
        return None  # it gives a target; what it denies is a record of meeting them
    return _target(registry, name, _this_year(today), answer.reason)


def profit_beside(answer: Answer, registry: SourceRegistry, documents) -> Seen | None:
    """The group's profit for the same years, for an answer that gives cash alone."""
    if answer.question_id != "cash_backed" or answer.score is None or not _CASH.search(answer.reason) or _PROFIT.search(answer.reason) or not isinstance(documents, dict):
        return None
    own = [(s.id, registry.passage(s.id)) for s in registry.all() if s.id in documents and CONSOLIDATED in s.title]
    cash = {n for _, text in own if _OPERATIONS.search(text) for n in _numbers(text)}
    if not {n for n in _numbers(answer.reason) if n % 1 or n >= 1000} & cash:
        return None  # the parent company's cash must not stand beside the group's profit
    rows = {(m[1].upper(), m[2], m[3].upper(), m[4], unit): page for page, text in reversed(own) if (unit := money_unit(text)) for m in _ROW.finditer(text)}
    if len({r[1] for r in rows}) != 1:
        return None
    (new, a, old, b, unit), page = next(iter(rows.items()))
    unit = _WORDS.get(unit.removeprefix("INR ").lower(), unit.removeprefix("INR "))
    return Seen(f"The group's profit for the year was INR {a} {unit} in {new} and INR {b} {unit} in {old}.", page)


def results(answer: Answer, answers: list[Answer], today: str) -> tuple[str, list[str]] | None:
    """The quarter just reported, from the answer on results, for an answer on news that leaves it out."""
    if answer.question_id != "news_flow" or answer.score is None or _RESULTS.search(answer.reason):
        return None
    latest = next((a for a in answers if a.question_id == "latest_results" and a.score is not None), None)
    for s in _SENTENCE.split(latest.reason.strip()) if latest else ():
        if (_PROFIT.search(s)) and _numbers(s) and max(_quarters(s), default=0) >= _quarter_of(today) - 1 and not re.search(r"\bnot\b", s):
            return s, latest.source_ids
    return None


def notes(answer: Answer, registry: SourceRegistry, name: str, today: str) -> list[str]:
    """What the analyst is asked to put in. Cash and news are asked for by musts.py."""
    rows = []
    if found := current_rate(answer, registry, today):
        rows.append(f'india names no condition of today. A page has one: "{found.line}" [{found.page}]. Say what it does to this company')
    if found := turned(answer, registry, today):
        rows.append(f'world is out of date: "{found.line}" [{found.page}]. Correct it, and mark what it does to this company now')
    if found := target(answer, registry, name, today):
        rows.append(f'guidance says there is no target, but a page already read gives one: "{found.line}" [{found.page}]. Correct it, and weigh it in the score')
    return rows


def fill(answers: list[Answer], registry: SourceRegistry, name: str, documents, today: str) -> list[Answer]:
    """The last word when the analyst did not. A mark never goes up here. Safe to repeat."""
    def put(a: Answer, text: str, pages: list[str], **more) -> Answer:
        return a.model_copy(update={"reason": f"{a.reason.rstrip()} {text}", "source_ids": list(dict.fromkeys([*a.source_ids, *pages])), **more})

    done = []
    for a in answers:
        if found := current_rate(a, registry, today):
            a = put(a, f'On conditions now, a page read says: "{found.line}"', [found.page])
        if found := turned(a, registry, today):
            a = put(a, f'But a newer page says: "{found.line}"', [found.page], score=min(a.score, 0))
        if (found := target(a, registry, name, today)) and found.line not in a.reason:
            a = put(a, f'But a page read does give a target: "{found.line}"', [found.page])
        if found := profit_beside(a, registry, documents):
            a = put(a, found.line, [found.page])
        if found := results(a, answers, today):
            a = put(a, f"The latest results are news too: {found[0]}", found[1])
        done.append(a)
    return done
