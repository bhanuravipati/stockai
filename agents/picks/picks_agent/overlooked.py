"""What an answer missed, though a page the team read has it: a later figure, or a target it says does not exist.

A check of an answer against the pages it cites cannot see either: the old figure is true, and the target is on a page
the answer does not cite. So these go from all the pages read to the answer. Why, and what was tried and dropped:
docs/superpowers/research/2026-12-23-open-problems.md, fifth round."""
import re
from dataclasses import dataclass
from datetime import date

from sentiment_agent.contract import Answer
from sentiment_agent.sources import SourceRegistry

from .knowledge import _SENTENCE

LINE_CHARS = 420
_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
_QUARTER = re.compile(r"\bQ([1-4])[\s,_-]*(?:FY)?[\s'_-]*(?:20)?(\d{2})\b", re.I)
_DATE = re.compile(rf"\b({'|'.join(_MONTHS)})[a-z]*\.?\s+(?:\d{{1,2}},?\s+)?20(\d{{2}})\b", re.I)
_HALF = re.compile(r"\bH([12])[\s,_-]*(?:FY)[\s'_-]*(?:20)?(\d{2})\b", re.I)
_YEAR = re.compile(r"\bFY\s?'?(?:20)?(\d{2})(?:\s?[-–]\s?(\d{2}))?\b", re.I)

_BOOK = re.compile(
    r"\b(?:AUM|assets? under management|loan book|order ?book)\b[^.;\d₹]{0,60}(?:\d+(?:\.\d+)?\s?%[^.;\d₹]{0,40})?"
    r"(?P<sum>(?:₹|Rs\.?|INR)?\s*(?P<n>\d[\d,]*(?:\.\d+)?)\s*(?P<unit>lakh crore|crore|cr|billion|bn|million|mn|GW|MW)s?\b)", re.I)
# What a builder has sold. A sum over a period, not a size at a date, so half a year may well differ much from a whole one.
_SOLD = re.compile(
    r"\b(?:booking value|bookings|pre-?sales)\b[^.;\d₹]{0,60}(?:\d+(?:\.\d+)?\s?%[^.;\d₹]{0,40})?"
    r"(?P<sum>(?:₹|Rs\.?|INR)?\s*(?P<n>\d[\d,]*(?:\.\d+)?)\s*(?P<unit>crore|cr|billion|bn|million|mn)s?\b)(?!\s+(?:for|at|from|in)\s+(?:its\s+)?(?:['\"‘“]|project))", re.I)
_SUM = re.compile(r"(?P<n>\d[\d,]*(?:\.\d+)?)\s*(?P<unit>lakh crore|crore|cr|billion|bn|million|mn|GW|MW)s?\b", re.I)
# "The order book as on 1 April 2026 is around Rs 73,882 crore": the date stands between the name and the sum.
_BOOK_ON = re.compile(
    rf"\b(?:AUM|assets? under management|loan book|order ?book)\b[^.;\d₹]{{0,60}}(?:(?:\d{{1,2}}(?:st|nd|rd|th)?\s+)?(?:{'|'.join(_MONTHS)})[a-z]*\.?\s+(?:\d{{1,2}},?\s+)?20\d{{2}}[^.;\d₹]{{0,40}})?"
    r"(?P<sum>(?:₹|Rs\.?|INR)?\s*(?P<n>\d[\d,]*(?:\.\d+)?)\s*(?P<unit>lakh crore|crore|cr|billion|bn|million|mn|GW|MW)s?\b)", re.I)
_SHRANK = 1.03  # less than this is rounding
_PROFIT = re.compile(r"\b(?:net profit|profit after tax|PAT)\b", re.I)
_OF_A_QUARTER = re.compile(r"\bquarter|\bQ[1-4]", re.I)
_NOT_FOUND = re.compile(r"\b(?:not|no|never|yet to)\b", re.I)
_UNITS = {"lakh crore": 1e5, "crore": 1, "cr": 1, "billion": 100, "bn": 100, "million": 0.1, "mn": 0.1, "gw": 1000, "mw": 1}
_PART = re.compile(r"\b(?:gold|home|housing|MSME|micro ?finance|co-?lending|off-?book|construction|retail|cells?|transformers?|standalone|segment)\b", re.I)
_HOPE = re.compile(r"\b(?:target\w*|guidance|guid(?:es|ed|ing)|goals?|aspir\w+|aim(?:s|ing)?|plans? to|expect\w*|by FY)\b", re.I)

_ANOTHER = re.compile(r"\band an?\b", re.I)  # "an order book and a 6 GW expansion"
_BROKEN = re.compile(r"\b\d{4,}(?:\.\d+)*\s?%|\d\.\d+\.\d+\s?%")  # "19-21%" that lost its dash

_DENIES = re.compile(r"\b(?:no|not|without|never)\b[^.;]{0,60}\b(?:targets?|goals?|figures?|numbers?|plan)\b", re.I)
_MEASURE = re.compile(r"\b(?:AUM|assets? under management|loan book|order ?book|balance[- ]sheet|revenue|sales|turnover|profit|PAT|EBITDA|margins?|RoA?E|RoCE|branches|stores|(?:module|cell|production|manufacturing|installed) capacity)\b", re.I)
_SIZE = re.compile(r"(?:₹|\bRs\.?|\bINR|\$)\s*\d|\d\s*(?:%|per ?cent|GW|MW|crore|billion|bn|branches|stores)", re.I)
_BY_YEAR = re.compile(r"\b(?:by|in|for)\s+(?:the end of\s+)?(?:FY\s?'?(?:20)?(\d{2})(?:\s?[-–]\s?(\d{2}))?|20(\d{2})(?:\s?[-–]\s?(\d{2}))?)\b", re.I)
_FULL_YEAR = re.compile(r"\b(?:full|this|current)[- ](?:fiscal |financial )?year\b", re.I)
_SUBJECT = re.compile(r"^\W*([A-Z][\w&]*(?:\s+[A-Z][\w&]*)*)\s+(?:targets?|aims?|plans?|expects?|has|is)\b")
_ITSELF = re.compile(r"^(?:the|our|its|it|we|management|company)\b", re.I)


_PCT = re.compile(r"(\d+(?:\.\d+)?)\s?(?:%|per ?cent)", re.I)
_ORGANIC = re.compile(r"\borganic(?:ally)?\s+(?:\w+\s+){0,2}?(?:growth|grew|revenue|cc|constant currency)\b|\b(?:growth|grew|rose)\s+(?:in\s+)?organic", re.I)
_BOUGHT = re.compile(r"\borganic|\binorganic|\bacqui(?:red|sition)|\bmerge[rd]|\bconsolidation of\b", re.I)

# Results that take in a company bought: not what the purchase cost, and not one still to come.
_TAKES_IN = re.compile(r"\b(?:includ(?:e|es|ed|ing)|incorporat(?:e|es|ed|ing)|inclusion of|consolidat(?:e|es|ed|ing|ion of))\b", re.I)
_A_PURCHASE = re.compile(r"\bacqui(?:red|sitions?)\b", re.I)
_NOT_SALES = re.compile(r"\b(?:costs?|expenses?|charges?|items?|interest|debt|funding|provisions?|goodwill|one-?offs?|will|would|once|expected)\b|\?", re.I)

# Sizes of a pipeline that go by a name of their own, so that a page can be searched for them.
_NAMED_SIZE = {
    "NMV": r"\bNMV\b|net merchandise value", "GMV": r"\bGMV\b|gross merchandise value", "orders": r"\border[- ]counts?\b|\borders placed\b|\bplaced orders\b",
    "TCV": r"\bTCV\b|total contract value", "AUM": r"\bAUM\b|assets? under management", "pre-sales": r"\bpre-?sales\b|\bbooking value\b",
}
_NOT_GIVEN = re.compile(r"\b(?:did not|does not|do not|didn't|not|no)\b(?=[^.;]*\b(?:give|gave|given|disclos\w+|state[ds]?|provided?|figures?|numbers?|found)\b)", re.I)
_REACHED = r"[^.;,]{{0,40}}\b(?:rose|grew|increased|fell|declined|was|were|stood at|reached|of|to|at|up|down)\b[^.;,]{{0,30}}\d"


# "we spend between INR400 crores to INR500 crores a year", "a guidance of about INR350 CR-INR450 CR for this fiscal year": capex.
_SPENDS = re.compile(r"\b(?:spend(?:ing)?|capex|invest(?:ing)?)\b[^.;?]{0,90}?(?:₹|\bRs\.?|\bINR)\s*\d[\d,.]*(?:\s*(?:crores?|cr|million|billion)\b)?(?:\s*(?:to|and|-|–)\s*(?:₹|Rs\.?|INR)?\s*\d[\d,.]*)?", re.I)
_A_YEAR = re.compile(r"\b(?:a|per|every|each|this|next|current|coming) (?:fiscal |financial )?(?:year|annum)\b|\bannually\b", re.I)
_WE = re.compile(r"\b(?:we|our)\b", re.I)


@dataclass(frozen=True)
class Seen:
    line: str
    page: str


def _quarters(text: str) -> list[int]:
    """Every period named, as one number that grows with time. Indian years: April 2026 is in Q1 FY27; "FY26" means its end."""
    found = [int(y) * 4 + int(q) for q, y in _QUARTER.findall(text)]
    for month, year in _DATE.findall(text):
        m = _MONTHS.index(month.lower())
        found.append((int(year) + (m >= 3)) * 4 + (m - 3) % 12 // 3 + 1)
    found += [int(y) * 4 + 2 * int(h) for h, y in _HALF.findall(text)]
    return found + [int(end or first) * 4 + 4 for first, end in _YEAR.findall(_HALF.sub(" ", _QUARTER.sub(" ", text)))]


def _this_year(today: str) -> int:
    now = date.fromisoformat(today)
    return (now.year + (now.month >= 4)) % 100


def _quarter_of(today: str) -> int:
    return _this_year(today) * 4 + (date.fromisoformat(today).month - 4) % 12 // 3 + 1


def _size(match: re.Match) -> tuple[bool, float]:
    """Whether it is power, not money, and how much in MW or in crore."""
    unit = match["unit"].lower()
    return unit in ("gw", "mw"), float(match["n"].replace(",", "")) * _UNITS[unit]


def _own_sentences(registry: SourceRegistry, name: str, ids=None):
    """Sentences about this company: on a page titled with its name, or in a clause that names it."""
    from .guards import _flat, _named, own_part  # guards calls this module at its end

    company = _named(name)
    for source in registry.all():
        titled = bool(company.search(source.title))
        for line in registry.passage(source.id).split("\n"):
            line = _flat(line)
            for sentence in _SENTENCE.split(line) if titled else own_part(line, company):
                if len(sentence) <= LINE_CHARS:
                    yield source, sentence, company


def _own_reports(registry: SourceRegistry):
    """Sentences of the company's own documents, joined where the page wraps them."""
    from .guards import _flat

    for source in registry.all():
        if "#page=" in source.url:
            yield from ((source, s) for s in _SENTENCE.split(_flat(registry.passage(source.id))) if len(s) <= LINE_CHARS)


def later_figure(answer: Answer, registry: SourceRegistry, name: str, today: str) -> Seen | None:
    """The size of the whole loan or order book, or a builder's sales, at a later date than the answer gives."""
    given = _quarters(answer.reason)
    sizes = [_size(m) for m in _SUM.finditer(answer.reason)]
    if answer.question_id != "order_book" or answer.score is None or not given or not sizes:
        return None
    best, now = None, _quarter_of(today)
    sold = bool(_SOLD.search(answer.reason))
    pattern, low, high = (_SOLD, 0.1, 10) if sold else (_BOOK, 0.6, 1.7)  # beyond that it is another measure or a misprint
    for source, sentence, _ in _own_sentences(registry, name):
        for m in pattern.finditer(sentence):
            if _HOPE.search(sentence) or _ANOTHER.search(m.group()) or _PART.search(sentence[max(0, m.start() - 40) : m.start("sum")]):
                continue
            when = max(_quarters(sentence) or _quarters(source.title) or [0])
            power, size = _size(m)
            near = [s for p, s in sizes if p == power and low < size / s < high]
            if max(given) < when <= now and near and not any(abs(size / s - 1) < 0.01 for s in near) and (best is None or when > best[0]):
                best = (when, Seen(sentence, source.id))
    return best[1] if best else None


def later_result(answer: Answer, registry: SourceRegistry, name: str, today: str) -> Seen | None:
    """The profit of a finished quarter newer than the one the answer gives."""
    given = [q for s in _SENTENCE.split(answer.reason) if not _NOT_FOUND.search(s) for q in _quarters(s)]
    if answer.question_id != "latest_results" or answer.score is None or not given:
        return None
    best = None
    for source, sentence, company in _own_sentences(registry, name):
        # A page titled with its name may list other companies' results too, so the sentence itself must name it.
        if not (company.search(sentence) and _PROFIT.search(sentence) and _OF_A_QUARTER.search(sentence) and _SUM.search(sentence)) or _HOPE.search(sentence):
            continue
        when = max(_quarters(sentence), default=0)
        if max(given) < when < _quarter_of(today) and (best is None or when > best[0]):
            best = (when, Seen(sentence, source.id))
    return best[1] if best else None


def earlier_bigger(answer: Answer, registry: SourceRegistry, name: str) -> Seen | None:
    """A larger order or loan book within the year before, when the answer marks its size as good."""
    given, books = _quarters(answer.reason), [_size(m) for m in _BOOK_ON.finditer(answer.reason)]
    if answer.question_id != "order_book" or (answer.score or 0) <= 0 or not given or not books:
        return None
    for source, sentence in [*((s, line) for s, line, _ in _own_sentences(registry, name)), *_own_reports(registry)]:
        for m in _BOOK_ON.finditer(sentence):
            if _HOPE.search(sentence) or _ANOTHER.search(m.group()) or _PART.search(sentence[max(0, m.start() - 40) : m.start("sum")]):
                continue
            power, size = _size(m)
            when = max(_quarters(sentence), default=0)
            if max(given) - 4 <= when < max(given) and all(p == power and _SHRANK < size / s < 1.7 for p, s in books):
                return Seen(sentence, source.id)
    return None


def _target(registry: SourceRegistry, name: str, first_year: int, told: str) -> Seen | None:
    """The nearest in time; one the page itself calls guidance first."""
    from .guards import _figures

    found = []
    for source, sentence, company in _own_sentences(registry, name):
        years = [int(b or d or a or int(c)) for a, b, c, d in _BY_YEAR.findall(sentence)]
        if not years and _FULL_YEAR.search(sentence) and (now := _QUARTER.search(source.title)):
            years = [int(now[2])]  # "for the full year", on a page about one of its quarters
        subject = _SUBJECT.search(sentence)
        others = subject and not company.search(subject[1]) and not _ITSELF.search(subject[1])
        if years and max(years) >= first_year and _HOPE.search(sentence) and _MEASURE.search(sentence) and _SIZE.search(sentence) and not others and not _BROKEN.search(sentence):
            figures = _figures(sentence)
            if figures and not figures <= _figures(told):
                found.append(("guidance" not in sentence.lower(), min(y for y in years if y >= first_year), len(found), Seen(sentence, source.id)))
    return min(found)[3] if found else None


def unseen_target(answer: Answer, registry: SourceRegistry, name: str, today: str) -> Seen | None:
    """A long-term target of the company, when the answer says there is none."""
    if answer.question_id != "vision" or answer.score is None or not _DENIES.search(answer.reason):
        return None
    found = _target(registry, name, _this_year(today) + 2, answer.reason)
    return None if found and any(_SIZE.search(s) and _BY_YEAR.search(s) and _HOPE.search(s) for s in _SENTENCE.split(answer.reason)) else found


def yearly_plan(answer: Answer, registry: SourceRegistry) -> Seen | None:
    """What management says it spends or will invest in a year, in its newest report, when the answer on its plans leaves it out."""
    from .guards import _figures

    if answer.question_id != "guidance" or answer.score is None:
        return None
    found = []
    for source, sentence in _own_reports(registry):
        when = max(_quarters(source.title), default=0)
        if when and not sentence.endswith("?") and _WE.search(sentence) and _SPENDS.search(sentence) and _A_YEAR.search(sentence):
            found.append((-when, len(found), Seen(sentence, source.id)))
    if not found:
        return None
    seen = min(found)[2]
    return None if _figures(_SPENDS.search(seen.line)[0]) & _figures(answer.reason) else seen


def own_growth(answer: Answer, registry: SourceRegistry, name: str) -> Seen | None:
    """The growth without a company it bought, from a page that also gives the growth the answer gives.

    Said in our words, with what it is measured against: pages set growth on the quarter before beside growth on the year."""
    from .guards import _QUARTERLY, _YEARLY, _flat, _named

    if answer.question_id != "latest_results" or answer.score is None or _BOUGHT.search(answer.reason):
        return None
    said, company, found, bought = {float(n) for n in _PCT.findall(answer.reason)}, _named(name), [], False
    for source in registry.all():
        text = _flat(registry.passage(source.id))
        # A whole number could be any growth; one with a decimal, on the same page, is this quarter's.
        if not company.search(source.title) or not any(n % 1 for n in said & {float(n) for n in _PCT.findall(text)}):
            continue
        for m in _ORGANIC.finditer(text):
            around = re.split(r"[;,]|(?<=[a-z%])\.\s", text[max(0, m.start() - 60) : m.start()])[-1] + re.split(r"[;,]|\.\s", text[m.start() : m.end() + 60])[0]
            figures = _PCT.findall(around)
            if len(figures) != 1 or float(figures[0]) in said or _HOPE.search(around):
                continue
            basis = "the quarter before" if re.search(_QUARTERLY, around, re.I) else "a year earlier" if re.search(_YEARLY, around, re.I) else ""
            found.append((figures[0], basis, source.id))
            bought = bought or bool(re.search(r"acqui|consolidation of|inorganic", text, re.I))
    if not bought or len({f[0] for f in found}) > 1:
        return None  # two organic figures: which one belongs to this growth is not clear
    figure, basis, page = max(found, key=lambda f: bool(f[1]))
    against = f"against {basis}" if basis else "though the page does not say against which period"
    return Seen(f"Not all of that growth is its own: without what it bought, growth was {figure}% {against}.", page)


def bought_growth(answer: Answer, registry: SourceRegistry, name: str) -> Seen | None:
    """A page that gives this quarter's growth and says a company it bought is in it, when no page gives the growth without."""
    from .guards import _flat, _named

    if answer.question_id != "latest_results" or answer.score is None or _BOUGHT.search(answer.reason) or own_growth(answer, registry, name):
        return None
    said, company, found = {n for n in _PCT.findall(answer.reason) if "." in n}, _named(name), []
    for source in registry.all():
        text = _flat(registry.passage(source.id))
        if company.search(source.title) and said & set(_PCT.findall(text)):
            found += [Seen(s, source.id) for s in _SENTENCE.split(text) if len(s) <= 300 and _TAKES_IN.search(s) and _A_PURCHASE.search(s) and not _NOT_SALES.search(s)]
    return min(found, key=lambda f: len(f.line), default=None)


def given_after_all(answer: Answer, registry: SourceRegistry, name: str) -> Seen | None:
    """A size the answer says was not given for a quarter, on a page about that quarter."""
    if answer.score is None:
        return None
    for denial in _SENTENCE.split(answer.reason):
        no, when = _NOT_GIVEN.search(denial), set(_quarters(denial))
        names = [p for p in _NAMED_SIZE.values() if no and re.search(p, denial[no.start() :], re.I)]
        if not names or len(when) != 1 or not _QUARTER.search(denial):
            continue
        best = None
        for source, sentence, _ in _own_sentences(registry, name):
            if _HOPE.search(sentence) or _PART.search(sentence) or _NOT_GIVEN.search(sentence) or set(_quarters(sentence)) - when:
                continue
            hits = sum(bool(re.search(rf"(?:{p}){_REACHED.format()}", sentence, re.I)) for p in names)
            if hits and _SUM.search(sentence) and when & set(_quarters(f"{source.title} {registry.passage(source.id)}")) and (best is None or hits > best[0]):
                best = (hits, Seen(sentence, source.id))
        if best:
            return best[1]
    return None


def notes(answer: Answer, registry: SourceRegistry, name: str, today: str) -> list[str]:
    """What the analyst is asked to look at again."""
    rows = []
    if later := later_figure(answer, registry, name, today):
        rows.append(f'{answer.question_id}: a later figure is on a page already read: "{later.line}" [{later.page}]. Use it, or say why not')
    if newer := later_result(answer, registry, name, today):
        rows.append(f'{answer.question_id}: a newer quarter is on a page already read: "{newer.line}" [{newer.page}]. Give that quarter, and mark it')
    if bigger := earlier_bigger(answer, registry, name):
        rows.append(f'{answer.question_id}: it was larger before: "{bigger.line}" [{bigger.page}]. Say that it shrank, and mark it so')
    if target := unseen_target(answer, registry, name, today):
        rows.append(f'{answer.question_id} says there is no target, but a page already read gives one: "{target.line}" [{target.page}]. Correct it, and weigh it in the score')
    if plan := yearly_plan(answer, registry):
        rows.append(f'{answer.question_id}: management gives what it plans to spend in a year: "{plan.line}" [{plan.page}]. Give it, and say what it is for')
    if own := own_growth(answer, registry, name):
        rows.append(f'{answer.question_id}: {own.line} Say so, and what each growth is measured against [{own.page}]')
    if bought := bought_growth(answer, registry, name):
        rows.append(f'{answer.question_id}: a company it bought is in this growth: "{bought.line}" [{bought.page}]. Say so, and give the growth without it if a page has it')
    if given := given_after_all(answer, registry, name):
        rows.append(f'{answer.question_id} says a figure was not given, but a page already read gives it: "{given.line}" [{given.page}]. Use it, and weigh it in the score')
    return rows


def add(answer: Answer, registry: SourceRegistry, name: str, today: str) -> Answer:
    """The last word when the analyst did not: the page is quoted beside the answer. A mark never goes up here."""
    if answer.question_id == "guidance" and answer.score is None:
        found = _target(registry, name, _this_year(today), "")
        # 0 is what the fixed marks give for clear targets with no record of meeting them.
        return Answer(question_id="guidance", score=0, reason=f'A page read gives a target: "{found.line}"', source_ids=[found.page]) if found else answer
    if (newer := later_result(answer, registry, name, today)) and newer.line not in answer.reason:
        # First, because a reader takes the first quarter named for the latest.
        answer = answer.model_copy(update={
            "score": min(answer.score, 1), "reason": f'The latest quarter on a page read: "{newer.line}" Before that: {answer.reason}',
            "source_ids": list(dict.fromkeys([*answer.source_ids, newer.page])),
        })
    if bigger := earlier_bigger(answer, registry, name):
        answer = answer.model_copy(update={
            "score": 0, "reason": f'{answer.reason.rstrip()} It was larger before: "{bigger.line}"', "source_ids": list(dict.fromkeys([*answer.source_ids, bigger.page])),
        })
    for found, words in ((later_figure(answer, registry, name, today), "A later figure is on a page read"), (unseen_target(answer, registry, name, today), "But a page read does give a target"),
                         (given_after_all(answer, registry, name), "But a page read does give it")):
        if found and found.line not in answer.reason:
            answer = answer.model_copy(update={"reason": f'{answer.reason.rstrip()} {words}: "{found.line}"', "source_ids": list(dict.fromkeys([*answer.source_ids, found.page]))})
    if (plan := yearly_plan(answer, registry)) and plan.line not in answer.reason:
        answer = answer.model_copy(update={"reason": f'{answer.reason.rstrip()} On its spending, management said: "{plan.line}"', "source_ids": list(dict.fromkeys([*answer.source_ids, plan.page]))})
    if own := own_growth(answer, registry, name):
        answer = answer.model_copy(update={"reason": f"{answer.reason.rstrip()} {own.line}", "source_ids": list(dict.fromkeys([*answer.source_ids, own.page]))})
    if bought := bought_growth(answer, registry, name):
        answer = answer.model_copy(update={
            "reason": f'{answer.reason.rstrip()} Not all of that growth is its own, and the growth without what it bought was not found: "{bought.line}"',
            "source_ids": list(dict.fromkeys([*answer.source_ids, bought.page])),
        })
    return answer
