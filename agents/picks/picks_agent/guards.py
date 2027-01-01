"""What code checks about an answer beyond "the figure is on the page": whose figure it is, whether a lender's cash is
counted before its loans were paid out, and whether a serious matter on a page was left unsaid."""
import re
from dataclasses import dataclass
from datetime import date, timedelta

from equity_agent.ingestion.periods import mixed_charts
from equity_agent.ingestion.tables import money_unit
from sentiment_agent.contract import Answer
from sentiment_agent.health import _numbers
from sentiment_agent.sources import SourceRegistry

from . import basis, consistent, gaps, musts, overlooked
from .knowledge import _CELLS, _NAMED, _SENTENCE, LABEL_WITHIN, _figures_and_dates, _roots

SERIOUS_CRORE, GRAVE_CRORE = 10, 1000  # below the first a fine is routine; from the second it alone can stop a purchase
SAME_AMOUNT = 0.01  # 9,291 and 9,292 crore are one matter
LINE_CHARS, MOST_MATTERS = 300, 3  # a longer "sentence" is a table or a chart, where nothing tells whose a figure is
_LEGAL = re.compile(r"\b(?:limited|ltd|private|pvt|company|corporation|corp|india|inc)\b\.?|[().,]", re.I)
# Bodies of firms a line can be about. "Market" and "sector" alone say nothing of whose a figure is.
_OTHERS = re.compile(
    r"\bNBFCs\b|\b(?:public|private)[- ]sector\s+(?:banks|lenders|companies)\b|\b(?:other|most|all|large|smaller?|domestic|foreign)\s+(?:banks|lenders|players|companies|firms|manufacturers)\b"
    r"|\b(?:peers|competitors|rivals)\b|\b(?:industry|sector)(?:[- ]wide|[’']s)?\s+(?:(?:gold|loan|credit|sales|revenue|total)\s+)*(?:grew|growth|rose|fell|disburse\w*|volumes?|sales|average|AUM)\b",
    re.I,
)
# Any of these in the answer's own sentence tells the reader it is not about the company alone.
_SAID = re.compile(
    _OTHERS.pattern + r"|\b(?:industry|sector|market|national(?:ly)?|nationwide|country|domestic|India|Indian|global(?:ly)?|world|China|banks|lenders|players|manufacturers|makers|factories|plants|stocks)\b", re.I,
)
_OWN = re.compile(r"\b(?:we|our|us|the company|the group|the bank|the firm|management|it|its|portfolio)\b", re.I)
_STATEMENT = re.compile(r"(?<=[.;!?])\s+(?=[^a-z])|\s*[•●▪]\s*|\n\s*\n")
_NET_CASH = re.compile(r"net\s+cash[^\n]*?operat\w*(?:\s+activities)?[^\n\d]*(?:\n[^\n\d]*){0,2}[^\n]*\d[^\n]*", re.I)
_LENDING = re.compile(r"\b(?:loans?|advances)\b", re.I)
_TROUBLE = re.compile(
    r"show[- ]cause|penalt|\bfined\b|\bfraud(?!\s*(?:risk|detection|prevention|management|monitoring))|money.launder|\braid|insolvenc|\bdefault(?:ed|s)?\b"
    r"|\bprobe\b|investigat|embezzl|siphon|tax (?:notice|demand)|recall(?:ed)? (?:order|notice)|\bbarred\b|\bbanned\b", re.I,
)
_AMOUNT = re.compile(r"(?:₹|`|\bRs\.?|\bINR)\s*(\d[\d,]*(?:\.\d+)?)[\s-]*(lakhs?\s+crores?|crores?|cr|lakhs?|millions?|mn|billions?|bn)?\b", re.I)
# Right before a sum, with no other sum between: "market capitalisation stood at about Rs 19,600 crore".
_SIZE = re.compile(r"(?:market cap\w*|market value|valued at|assets? under management|\bAUM|loan book|revenue|turnover|sales|profit|net worth|share price)[^\d₹]{0,30}$", re.I)
# Money put in or raised: "a Rs 5,000 crore investment on track despite tax notice". Before the sum or right after it.
_RAISED = re.compile(r"\b(?:rais(?:e|es|ing)|invest(?:s|ed|ing)?|infus\w+|allot\w*|borrow\w*)\b[^\d₹]{0,25}$", re.I)
_FUNDS = re.compile(r"^\s*(?:\w+[- ]){0,2}(?:investment|infusion|QIP|fund[- ]?rais\w*|capital raise|rights issue|preferential|IPO|stake|orders?|deal|acquisition|share sale)\b", re.I)
_CRORE = {"lakhcrore": 1e5, "crore": 1, "cr": 1, "lakh": 0.01, "million": 0.1, "mn": 0.1, "billion": 100, "bn": 100, "": 1e-7}

_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
_WEEKDAY = re.compile(rf"\b({'|'.join(_DAYS)})\b", re.I)
_MONTH = rf"(?:{'|'.join(_MONTHS)})[a-z]*"
_FULL_DATE = re.compile(rf"\b(?:(\d{{1,2}})\s+({_MONTH})|({_MONTH})\s+(\d{{1,2}})),?\s+(20\d{{2}})\b", re.I)


@dataclass(frozen=True)
class NotItsOwn:
    figure: float
    sentence: str
    line: str
    page: str


@dataclass(frozen=True)
class Matter:
    crore: float
    line: str
    page: str


def _flat(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _named(name: str) -> re.Pattern:
    """The company as a page writes it: its first two words, so that a sister company is not taken for it."""
    return re.compile(r"\b" + r"\s+".join(map(re.escape, re.sub(r"^\s*the\b", " ", _LEGAL.sub(" ", name), flags=re.I).split()[:2])) + r"\b", re.I)


_TURN = re.compile(r";\s+|,?\s+\b(?:while|whereas|whilst)\b|,\s+(?:but|as)\b", re.I)
_SAME_ONE = re.compile(r"\W*(?:it|its|the (?:company|firm|lender|bank|group|stock|shares?))\b", re.I)


def own_part(line: str, company: re.Pattern) -> list[str]:
    """What a line says of this company: clauses that name it, or that go on with "it" or "the company" right after one.

    A page on a whole trade names many companies in one paragraph, and one's trouble is not another's."""
    found = []
    named = False  # whether the last clause was about the company
    for sentence in _SENTENCE.split(line):
        clauses = [c for c in _TURN.split(sentence) if c.strip()]
        kept = []
        for clause in clauses:
            named = bool(company.search(clause)) or (named and bool(_SAME_ONE.match(clause)))
            if named:
                kept.append(clause)
        if kept:
            found.append(sentence if len(kept) == len(clauses) else "; ".join(c.strip() for c in kept))
    return found


def _figures(text: str) -> set[float]:
    return _figures_and_dates(_NAMED.sub(" ", text))[0]


def whose(reason: str, ids: list[str], registry: SourceRegistry, name: str) -> list[NotItsOwn]:
    """Figures the pages give only for others, such as all lenders, in a sentence that does not say so."""
    company, found = _named(name), []
    statements = [(i, s) for i in ids for s in map(_flat, _STATEMENT.split(registry.passage(i))) if s]
    for sentence in _SENTENCE.split(reason.strip()):
        if _SAID.search(sentence):
            continue
        for figure in sorted(_figures(sentence)):
            where = [(i, s) for i, s in statements if figure in _numbers(s)]
            theirs = [(i, s) for i, s in where if _OTHERS.search(s) and not _OWN.search(s) and not company.search(s)]
            clear = [(i, s) for i, s in theirs if len(s) <= LINE_CHARS]
            if clear and len(theirs) == len(where):
                found.append(NotItsOwn(figure, sentence, clear[0][1], clear[0][0]))
    return found


def cash_after_loans(reason: str, ids: list[str], registry: SourceRegistry) -> tuple[str, str] | None:
    """The page and final operating cash line, when only the line before loans were paid out is given."""
    said = _numbers(reason)
    for i in ids:
        text = registry.passage(i)
        rows = list(_NET_CASH.finditer(text))
        if len(rows) < 2 or not _LENDING.search(text[rows[0].end() : rows[-1].start()]):
            continue
        before, after = _numbers(rows[0][0]), _numbers(rows[-1][0])
        if (said & before) - after and not said & (after - before):
            unit = money_unit(text)
            return i, _flat(rows[-1][0]) + (f" ({unit})" if unit else "")
    return None


def amounts(text: str) -> list[float]:
    """Every sum of rupees in a text, in crores."""
    return [float(n.replace(",", "")) * _CRORE[re.sub(r"s\b|\s", "", unit.lower())] for n, unit in _AMOUNT.findall(text)]


def is_trouble(text: str) -> bool:
    return bool(_TROUBLE.search(text))


def claims(sentence: str) -> list[float]:
    """The sums in a sentence about trouble, without those that only say how big the company is or what it raised."""
    return [a for m in _AMOUNT.finditer(sentence) if not (_SIZE.search(before := sentence[: m.start()]) or _RAISED.search(before) or _FUNDS.search(sentence[m.end() :])) for a in amounts(m[0])]


def trouble_amount(text: str) -> float:
    """The largest sum, in crores, in a sentence that speaks of trouble. 0 when none is given."""
    return max((a for s in _SENTENCE.split(text) if is_trouble(s) for a in claims(s)), default=0)


def open_matters(registry: SourceRegistry, name: str, said: list[str], documents=()) -> list[Matter]:
    """Large notices, penalties and frauds that web pages tie to the company and nothing in `said` mentions, largest first."""
    company, known, found = _named(name), [a for text in said for a in amounts(text)], []
    same = lambda a, b: abs(a - b) <= SAME_AMOUNT * max(a, b)  # noqa: E731
    for source in registry.all():
        if source.id in documents:
            continue  # claims in the company's own accounts are a standing check
        for line in registry.passage(source.id).split("\n"):
            if not company.search(line):
                continue
            for sentence in own_part(line, company):
                if _TROUBLE.search(sentence) and (sums := claims(sentence)) and (most := max(sums)) >= SERIOUS_CRORE:
                    if not any(same(most, a) for a in [*known, *(m.crore for m in found)]):
                        found.append(Matter(most, _flat(sentence)[:LINE_CHARS], source.id))
    return sorted(found, key=lambda m: -m.crore)[:MOST_MATTERS]


_OPEN = re.compile(r"show[- ]cause|alleg|accus|\bnotice|\bprob(?:e|ing)\b|investigat|\bproposed\b", re.I)
_DECIDED = re.compile(r"guilty|convict|\bbarred\b|\bbanned\b|\bimposed\b|\bfined\b|arrest|charge-?\s?sheet|\bsettled\b|ordered to|disgorg|admitted|found (?:to have|that|liable)", re.I)
_NOT_SO = re.compile(r"\b(?:not|no|nor|without|never|yet to|may|could|would|if|potential)\b[^.;,)]{0,40}", re.I)


def stage_of(text: str) -> str:
    """"alleged" when a text speaks of a notice, claim or probe and of nothing decided or in force. In doubt "found", the stricter reading."""
    return "alleged" if _OPEN.search(text) and not _DECIDED.search(_NOT_SO.sub(" ", text)) else "found"


PAUSED = "A court has paused the proceedings over the Rs {} crore claim for now, which is not a ruling on it."
CANCELLED = "has since cancelled"
_COURT = re.compile(r"\bcourt|tribunal|\bITAT\b|\bNCLA?T\b|\bHC\b", re.I)
_STAY = re.compile(r"\bstay(?:ed|ing)\b(?!\s+(?:weak|flat|low|high|firm|under|in|at|above|below|put|away|silent|range|around|near))|\bcourt stay\b|\binterim (?:stay|relief)\b|\bgrant\w* (?:an? )?stay\b", re.I)
_CANCEL = re.compile(r"\bquashed\b|\bset aside\b|\bstruck down\b|\bwithdr(?:ew|awn)\b", re.I)
_ENDED = re.compile(r"\bvacated?\b|\blifted\b|\bupheld\b|\bdismissed\b", re.I)
_ONLY_HOPED = re.compile(r"\?$|\b(?:seek\w*|sought|plea|could|would|should|if|whether|unless|ask\w*|hop\w+|request\w*|refus\w+|reject\w*|declin\w+|no stay|not)\b|(?-i:\bmay\b)", re.I)
_STATUS_SAID = re.compile(r"\bstay(?:ed|s|ing)?\b|\bpaus|interim relief|quash|set aside|struck down|withdrawn|\bcancelled\b", re.I)


def with_status(text: str, ids: list[str], registry: SourceRegistry, name: str = "") -> tuple[str, list[str]]:
    """The text with what a court has since done about the same sum, when pages say so and it does not. `name`: pages must name the company."""
    sums = [a for s in _SENTENCE.split(text) if is_trouble(s) for a in claims(s) if a >= SERIOUS_CRORE]
    if not sums or _STATUS_SAID.search(text):
        return text, ids
    company, found = _named(name) if name else None, {}
    for page in [*ids, *(s.id for s in registry.all() if s.id not in ids)]:
        whole = registry.passage(page)
        if company and not company.search(whole):
            continue
        for sentence in (s.strip() for line in whole.split("\n") for s in _SENTENCE.split(line)):
            about = next((b for b in sums for a in amounts(sentence) if abs(a - b) <= SAME_AMOUNT * max(a, b)), None)
            if about is None or not _COURT.search(sentence) or _ONLY_HOPED.search(sentence):
                continue
            if _ENDED.search(sentence):
                return text, ids  # the relief is over, or pages disagree: code cannot say where it stands
            for what, pattern in ((f"A court or tribunal {CANCELLED} the Rs {{}} crore claim.", _CANCEL), (PAUSED, _STAY)):
                if pattern.search(sentence):
                    found.setdefault(what, (page, about))
                    break
    if len(found) != 1:
        return text, ids
    (what, (page, about)), = found.items()
    return f"{text.rstrip()} {what.format(f'{about:,.10g}')}", list(dict.fromkeys([*ids, page]))


def parts(text: str) -> list[str]:
    """A reason in pieces that can be checked alone. Never cut inside a sentence but at a semicolon, so no "because" is lost."""
    return [p.strip() for s in _SENTENCE.split(text.strip()) for p in re.split(r";\s+", s) if p.strip()]


def wrong_days(reason: str, ids: list[str], registry: SourceRegistry) -> list[tuple[str, str]]:
    """Dates given a weekday they do not fall on, with the date meant: a page says "on Monday" and the writer took the page's own date."""
    found = []
    for sentence in _SENTENCE.split(reason.strip()):
        days = {d.lower() for d in _WEEKDAY.findall(sentence)}
        dates = [(m[0], m[1] or m[4], m[2] or m[3], m[5]) for m in _FULL_DATE.finditer(sentence)]
        if len(days) != 1 or len(dates) != 1:
            continue  # which day belongs to which date is not certain
        (day,), (written, number, month, year) = days, dates[0]
        try:
            given = date(int(year), _MONTHS.index(month[:3].lower()) + 1, int(number))
        except ValueError:
            continue
        back = (given.weekday() - _DAYS.index(day)) % 7
        if back and any(day in registry.passage(i).lower() for i in ids):
            meant = given - timedelta(days=back)
            fixed = written.replace(number, str(meant.day), 1).replace(month, meant.strftime("%B") if len(month) > 3 else meant.strftime("%b"), 1).replace(year, str(meant.year))
            found.append((written, fixed))
    return found


_BAD_LIST = re.compile(r"\W*(?:negative points|weaknesses|key concerns|what went wrong)\W*", re.I)
_WORSE = re.compile(
    r"(?:stage [23]|NPAs?|slippages?|credit costs?)\b[^.;]{0,80}\b(?:rose|increas\w+|up|worsen\w+|deteriorat\w+|jump\w+|spik\w+)"
    r"|(?:provision coverage|margins?(?! calls?)|market share|order (?:book|inflows?)|volumes?|profit|PAT|EBITDA|revenue|asset quality)\b[^.;,]{0,60}\b(?:declin\w+|fell|dropp\w+|contract\w+|shrank|shrunk|slipp\w+|deteriorat\w+|down)\b", re.I,
)
_ON_ONE = re.compile(r"(?:concentration|largest customer|top (?:five|ten|5|10) customers)", re.I)
MOST_UNSAID = 3


@dataclass(frozen=True)
class Unsaid:
    line: str
    page: str


def _bad_news(page: str, registry: SourceRegistry, name: str) -> list[str]:
    """Lines with figures that say something got worse at this company, or, in the page's own list of negatives, that it leans on one customer."""
    company, lines, found, listed = _named(name), [_flat(x) for x in registry.passage(page).split("\n")], [], 0
    titled = any(company.search(s.title) for s in registry.all() if s.id == page)
    for n, line in enumerate(lines):
        if _BAD_LIST.fullmatch(line):
            listed = 8 if titled or any(company.search(x) for x in lines[max(0, n - 40) : n]) else 0
            continue
        if listed and len(line) < 40 and not line.endswith("."):
            listed = 0  # the next heading
        rows = [line] if listed else own_part(line, company)
        found += [r for r in rows if len(r) <= LINE_CHARS and (_WORSE.search(r) or (listed and _ON_ONE.search(r))) and _figures(r) and r not in found]
        listed = max(0, listed - 1)
    return found


def left_out(answers: list[Answer], registry: SourceRegistry, name: str, documents=()) -> dict[str, list[Unsaid]]:
    """Bad news on a web page an answer with a good mark rests on, which no answer mentions."""
    told = [_figures(a.reason) for a in answers]
    found: dict[str, list[Unsaid]] = {}
    for a in answers:
        if (a.score or 0) <= 0 or a.question_id == "crowd_mood":
            continue
        for page in (i for i in a.source_ids if i not in documents):
            for line in _bad_news(page, registry, name):
                figures = _figures(line)
                if len(found.get(a.question_id, [])) < MOST_UNSAID and not any(2 * len(figures & t) >= len(figures) for t in told):
                    found.setdefault(a.question_id, []).append(Unsaid(line, page))
                    told.append(figures)
    return found


def complete(answers: list[Answer], registry: SourceRegistry, name: str, documents=()) -> list[Answer]:
    """Quotes what was still left out. An answer that kept it back does not keep a full mark."""
    unsaid = left_out(answers, registry, name, documents)
    return [
        a.model_copy(update={"score": min(a.score, 1), "reason": " ".join([a.reason.rstrip(), "A page this rests on also says:", *(f'"{u.line}"' for u in unsaid[a.question_id])])})
        if a.question_id in unsaid else a for a in answers
    ]


def nameless(reason: str, ids: list[str], registry: SourceRegistry) -> dict[str, list[float]]:
    """Sentences with figures that stand only in a chart of several series, where nothing says which series each belongs to."""
    unknown, named = set(), set()
    for i in ids:
        text = registry.passage(i)
        chart = mixed_charts(text)
        for n, line in enumerate(text.split("\n")):
            (unknown if n in chart else named).update(_numbers(line))
    return {s: sorted(bad) for s in _SENTENCE.split(reason.strip()) if (bad := _figures(s) & (unknown - named))}


_AXIS = re.compile(r"\b(?:[QH]\d|9M)?\s?FY\s?\d{2,4}\b", re.I)  # a chart's row of periods names nothing


def misnamed(reason: str, ids: list[str], registry: SourceRegistry) -> dict[str, list[tuple[float, str]]]:
    """Sentences with figures whose only printed names, above and below them on a slide, share no word with the sentence."""
    lines = [registry.passage(i).split("\n") for i in ids]
    found = {}
    for sentence in _SENTENCE.split(reason.strip()):
        about, wrong = _roots(sentence), []
        for figure in sorted(_figures(sentence)):
            names, sure = [], True
            for page in lines:
                for at, line in enumerate(page):
                    if figure not in _numbers(line):
                        continue
                    if not _CELLS.match(line):
                        sure = False  # not a chart's row without a name: nothing certain can be said
                        break
                    for step in (-1, 1):
                        near = (page[i] for i in range(at + step, at + step * (LABEL_WITHIN + 1), step) if 0 <= i < len(page))
                        names += [n for n in near if _roots(_AXIS.sub(" ", n))][:1]
            # A name that starts small or in brackets is the end of a longer one, whose start stands further up.
            if sure and names and all(n.strip()[0].isupper() for n in names) and not any(about & _roots(n) for n in names):
                wrong.append((figure, _flat(names[0])))
        if wrong and about:
            found[sentence] = wrong
    return found


_OF_ALL = re.compile(r"\(\s*(?:an?\s+|the\s+)?(?:whole\s+)?(?:industry|sector|market)(?:[- ]wide)?\s+(?:figure|number|total|count)s?\b", re.I)
WHOLE_TRADE = "That is a figure for the whole industry, not for this company."


def said_of_all(texts: list[str]) -> set[float]:
    """Figures that some part of the report says are the whole industry's."""
    return set().union(*(_figures(s) for t in texts for s in _SENTENCE.split(t.strip()) if _OF_ALL.search(s)))


def not_said(text: str, market: set[float]) -> list[float]:
    """Those of them that this text gives without saying so."""
    return sorted(set().union(*(_figures(s) & market for s in _SENTENCE.split(text.strip()) if not _SAID.search(s))))


def say_whose(text: str, market: set[float]) -> str:
    return " ".join(f"{s} {WHOLE_TRADE}" if not_said(s, market) and WHOLE_TRADE not in text else s for s in _SENTENCE.split(text.strip())) if market else text


_LENDER = re.compile(r"\bbank|credit services|mortgage financ|\blend", re.I)
LENDING_IS_NORMAL = "Cash going out as new loans is normal for a lender, so this counts neither for nor against it."
_OPERATING_CASH = re.compile(r"operating (?:cash|activities)|cash (?:from|used in) operat", re.I)
_FIRST_SUM = re.compile(r"(\(\s*)?\d{1,3}(?:,\d{2,3})+(?:\.\d+)?")
_OWN_MEASURE = re.compile(r"\bAUM\b|\brevenue\b|\border book\b|\bcompany\b|\bour\b|\bits\b", re.I)
_PERCENT = re.compile(r"(\d+(?:\.\d+)?)\s*(?:%|per ?cent)")
_TRADE = re.compile(_SAID.pattern + r"|\bNBFC\b", re.I)  # one word on the trade is enough here
FAST_GROWTH = 15  # percent a year, as MARKS says


def _went_out_as_loans(ids: list[str], registry: SourceRegistry, industry: str | None) -> bool:
    """Whether a lender's cash outflow is its lending. Not when cash was already going out before any loan was made."""
    if not _LENDER.search(industry or ""):
        return False
    pages = [t for i in ids if (t := registry.passage(i)) and _LENDING.search(t)]
    for text in pages:
        rows = list(_NET_CASH.finditer(text))
        if len(rows) > 1 and (first := _FIRST_SUM.search(rows[0][0])) and first[1]:
            return False
    return bool(pages)


def only_lending(text: str, ids: list[str], registry: SourceRegistry, industry: str | None) -> bool:
    """Whether an objection only says that a lender's cash went out."""
    return bool(_OPERATING_CASH.search(text)) and not is_trouble(text) and _went_out_as_loans(ids, registry, industry)


def _industry_growth(reason: str, name: str) -> float:
    """The largest growth a reason gives for the industry, in percent."""
    company, most = _named(name), 0.0
    for sentence in _SENTENCE.split(reason):
        for part in sentence.split(";"):
            theirs = False  # whether the clauses so far speak of the trade
            for clause in re.split(r",\s", part):
                own = re.search(r"\bcompany\b", clause, re.I) or company.search(clause)
                theirs = not own and bool(_TRADE.search(clause) or (theirs and not _OWN_MEASURE.search(clause)))
                if theirs:
                    most = max([most, *map(float, _PERCENT.findall(clause))])
    return most


# What an answer to these two must speak of. Measured on 38 answers of 12 companies: only the ones about something else lack it.
_ON_SUBJECT = {
    "clean_record": re.compile(
        r"penal|\bfine[ds]?\b|notice|regulat|\bSEBI\b|\bRBI\b|USFDA|court|tribunal|litigat|lawsuit|disput|\bcases?\b|investigat|\bprobe|raid|fraud|violat|complian|complain|settle"
        r"|warning|\border(?:s|ed)?\b(?! (?:book|inflow|win|worth))|\bbann?(?:ed)?\b|default|demand|arbitrat|alleg|contingent|\bclaims?\b|inspection|resign|auditor|governance|wrongdoing|trouble", re.I),
    "expansion": re.compile(
        r"capacit|\bplants?\b|factor(?:y|ies)|branch|\bstores?\b|outlets?|capex|capital expenditure|expan|acqui|invest|launch|\bbeds?\b|\bbuild|set(?:ting)? up|commission|facilit|\b[MG]W\b"
        r"|mtpa|\benter(?:s|ed|ing)?\b|new (?:project|market|unit|hospital|line|cit|countr)", re.I),
}


def off_subject(question_id: str, reason: str) -> bool:
    return question_id in _ON_SUBJECT and not _ON_SUBJECT[question_id].search(reason)


_ECONOMY = re.compile(
    r"\brepo\b|\brates?\b|\binterest\b|inflation|\bCPI\b|\brupee\b|\bGDP\b|econom|monsoon|El Ni[nñ]o|\brural\b|\bprices?\b|\bcosts? (?:rise|rose|inflation)|(?:commodity|food|fuel|input)[^.;]{0,20}\bcosts?"
    r"|\b(?:bps?|basis points?)\s+(?:rise|increase|hike|cut|fall)|(?:variable|floating)[- ]rate|\bFX\b|\bhedg", re.I)
_EFFECT = re.compile(r"\bmargins?\b|profit|earnings|\bsales\b|revenue|borrow|\bdebt\b|\bloans?\b|collateral|deposit|customers?|buyers?|orders?\b|volumes?|\bEMIs?\b", re.I)
# True both when nobody wrote the link and when the checker could not confirm it and cut it.
NO_LINK = "How this reaches the company was not confirmed, so it counts neither for nor against it."


def no_effect(answer: Answer) -> bool:
    """A mark on the Indian economy with no sentence that ties the economy to sales, costs or loans."""
    return answer.question_id == "india" and bool(answer.score) and not any(_ECONOMY.search(s) and _EFFECT.search(s) for s in _SENTENCE.split(answer.reason))


def fair_mark(answer: Answer, registry: SourceRegistry, name: str, industry: str | None) -> Answer:
    """Where MARKS sets a hard condition, code holds every company to it."""
    score, reason = answer.score, answer.reason
    if score is None:
        return answer
    if answer.question_id in ("demand", "industry_future") and score > 0:
        if score == 2 and _industry_growth(reason, name) <= FAST_GROWTH:
            score = 1
        if answer.question_id == "demand" and not _TRADE.search(reason):
            score = 0  # the company's own growth is not its industry's
    if no_effect(answer):
        score, reason = 0, f"{reason.rstrip()} {NO_LINK}"
    if answer.question_id == "cash_backed" and score < 0 and _went_out_as_loans(answer.source_ids, registry, industry):
        score, reason = 0, f"{reason.rstrip()} {LENDING_IS_NORMAL}"
    return answer.model_copy(update={"score": score, "reason": reason})


def finish(answers: list[Answer], registry: SourceRegistry, name: str, industry: str | None, documents=(), today: str = "") -> list[Answer]:
    """Fair marks, then what was left out or overlooked. Safe to repeat."""
    answers = [basis.fix(consistent.fix(a, registry), registry, name) for a in answers]
    marked = complete([a if a.question_id == "crowd_mood" else fair_mark(a, registry, name, industry) for a in answers], registry, name, documents)
    marked = [musts.add(a, registry, documents) for a in marked]
    if not today:
        return marked
    return gaps.fill([overlooked.add(a, registry, name, today) for a in marked], registry, name, documents, today)


_CHANGE = re.compile(r"\s*(\()?,?\s*\b(up|down) from (?=((?:₹|Rs\.?|INR)?\s*\d[\d,]*(?:\.\d+)?\s*(?:%|per ?cent|(?:lakh )?crores?|lakhs?|million|billion)?))\3([^,.;()]*)(\))?", re.I)


def wrong_way(reason: str) -> list[str]:
    """"Up from" and "down from" that no figure before them in the sentence bears out."""
    found = []
    for sentence in _SENTENCE.split(reason.strip()):
        if re.search(r"\bloss(?:es)?\b|[-−(]\s*₹?\d[\d,.]*\)|\s[-−]\d", sentence, re.I):
            continue  # with negative figures "up" can mean either
        for m in _CHANGE.finditer(sentence):
            read = (lambda t: [float(x) for x in _PERCENT.findall(t)]) if _PERCENT.fullmatch(m[3].strip()) else amounts
            old, before = read(m[3]), read(sentence[: m.start()])
            if not old or not before or re.search(r"\bto\b[^a-z]*\d", m[4]):
                continue
            if not any(b > old[0] if m[2].lower() == "up" else b < old[0] for b in before):
                found.append(m[0])
    return found


_YEARLY = r"(?:YoY|Y-o-Y|year[- ]on[- ]year|year[- ]over[- ]year|annually)"
_QUARTERLY = r"(?:sequential(?:ly)?|QoQ|Q-o-Q|quarter[- ]on[- ]quarter|quarter[- ]over[- ]quarter)"


def wrong_basis(reason: str, ids: list[str], registry: SourceRegistry) -> list[str]:
    """Percentages given beside a yearly one that their page calls a change on the quarter before."""
    text = " ".join(_flat(registry.passage(i)) for i in ids)
    found = []
    for sentence in _SENTENCE.split(reason.strip()):
        if not re.search(_YEARLY, sentence, re.I) or re.search(_QUARTERLY + r"|quarter before|previous quarter|prior quarter", sentence, re.I):
            continue
        for figure in dict.fromkeys(_PERCENT.findall(sentence)):
            n = rf"(?<![\d.]){re.escape(figure)}\s?%"
            said = lambda basis: re.search(rf"{n}\s+{basis}|{basis} (?:growth )?(?:of )?{n}", text, re.I)  # noqa: E731, B023
            if said(_QUARTERLY) and not said(_YEARLY) and f"The {figure}% is against" not in reason:
                found.append(figure)
    return found


def problems(answer: Answer, registry: SourceRegistry, name: str) -> list[str]:
    """What the analyst is asked to correct."""
    rows = [
        f'{answer.question_id}: {f.figure:g} is not the company\'s own figure. The page says "{f.line}" [{f.page}]. Say whose it is, or leave it out'
        for f in whose(answer.reason, answer.source_ids, registry, name)
    ]
    if off_subject(answer.question_id, answer.reason):
        rows.append(f"{answer.question_id}: this does not answer the question. Answer what is asked, or save null")
    if no_effect(answer):
        rows.append("india: say how this reaches this company's own sales, costs or loans, with a page that shows it, or score 0")
    if cash := cash_after_loans(answer.reason, answer.source_ids, registry):
        rows.append(f'{answer.question_id}: that cash figure is before loans were paid out. Give the final line too: "{cash[1]}" [{cash[0]}]')
    rows += [
        f"{answer.question_id}: {', '.join(f'{f:g}' for f in figures)} stand in a chart, and the page does not say which of its series they belong to. Use a figure with its name, or leave this out"
        for figures in nameless(answer.reason, answer.source_ids, registry).values()
    ]
    rows += [
        f'{answer.question_id}: {figure:g} stands on the slide by the name "{label}", which is not what you call it. Use its printed name, or leave it out'
        for wrong in misnamed(answer.reason, answer.source_ids, registry).values() for figure, label in wrong
    ]
    rows += [f'{answer.question_id}: "{change.strip(" ,()")}" is the wrong way round for the figures before it. Read the page again' for change in wrong_way(answer.reason)]
    rows += [f"{answer.question_id}: the page gives {figure}% as growth on the quarter before, not on a year earlier. Say so" for figure in wrong_basis(answer.reason, answer.source_ids, registry)]
    rows += [f"{answer.question_id}: {written} falls on another day of the week. The page's weekday makes it {meant}" for written, meant in wrong_days(answer.reason, answer.source_ids, registry)]
    return [*rows, *consistent.problems(answer, registry), *basis.problems(answer, registry, name)]


_IDS_IN_BRACKETS = re.compile(r"\s*[(\[](?:earlier|see|also|from|pages?|sources?|and|[\s,;/]|s\d+)*[)\]]")
_ID = re.compile(r"\bs\d+\b")


def without_ids(text: str, registry: SourceRegistry) -> str:
    """Page ids such as s215 mean nothing to a reader. The pages are listed beside the text."""
    if not any(registry.has(i) for i in _ID.findall(text)):
        return text
    text = _IDS_IN_BRACKETS.sub(lambda m: "" if any(registry.has(i) for i in _ID.findall(m[0])) else m[0], text)

    def named(m: re.Match) -> str:
        if not registry.has(m[0]):
            return m[0]
        return "Another page" if not (before := text[: m.start()].rstrip()) or before[-1] in ".!?" else "another page"

    return _ID.sub(named, text)


_PLAIN = r"(?:(?!\b(?:but|and|is|are|was|were)\b)[^.;,])*"  # one clause, so that no other fact rides along
_NOT_FOUND = re.compile(rf"(?:no\b{_PLAIN}\b(?:was|were|is|are)|{_PLAIN}\b(?:was|were|is|are) not) (?:found|given|shown|disclosed|stated|available|quantified)\b{_PLAIN}[.;]?\s*$", re.I)
# "Groww gives no competitor price in the pages read": the same remark with the company as its subject.
_GIVES_NO = re.compile(rf"(?:\w+ ){{1,4}}(?:gives?|reports?|discloses?|states?|provides?) no\b{_PLAIN}[.;]?\s*$", re.I)
_SO = re.compile(r",\s+so (?:the )?(?:pressure|risk|threat|effect|impact|outlook|picture)\b[^.;]*(?=[.;]?\s*$)", re.I)  # the analyst's own conclusion, which no page prints
_WHERE_LOOKED = re.compile(r"\s+(?:in|on|from|by) the (?:passages?|pages?|sources?)(?: (?:read|seen|shown))?\b", re.I)
_TURN_TO = re.compile(r",?\s+(?:but|though|although|and|yet|while)\s+(?=(?:no|the)\b)", re.I)
# "No penalty was found" speaks for the company, so it has to be proved like any other fact.
_COMFORT = re.compile(r"pledg|encumb|audit|qualif|resign|related.party|litigat|court|regulat|disput|\bcases?\b|concern|violat|negative|adverse|trouble|problem|emphasis|opinion", re.I)


def set_aside(text: str) -> tuple[str, str]:
    """A reason without its remarks on what was not found, and those remarks. No page can prove them, so the checker would refuse them."""
    facts, aside = [], []
    for piece in parts(text):
        head, tail = "", piece
        if turns := list(_TURN_TO.finditer(piece)):
            head, tail = piece[: turns[-1].start()], piece[turns[-1].end() :]
        if not _NOT_FOUND.match(tail):
            head, tail = "", piece
        if not (_NOT_FOUND.match(tail) or (not head and _GIVES_NO.match(tail))) or _numbers(tail) or is_trouble(tail) or _COMFORT.search(tail):
            facts.append(piece)
            continue
        if head:
            facts.append(head)
        tail = _WHERE_LOOKED.sub("", tail).rstrip(" .")
        aside.append(f"{tail[0].upper()}{tail[1:]}.")
    plain = [f if not (so := _SO.search(f)) or _numbers(so[0]) else f"{_SO.sub('', f).rstrip(' .')}." for f in facts]
    if not facts or (not aside and plain == facts):
        return text, ""
    return " ".join(f.rstrip(" .") + "." for f in plain), " ".join(aside)


_OWN_MARK = re.compile(r",?\s+so (?:it|this|the (?:score|mark)) (?:is|was|gets|scores|stays)(?: \w+){0,3} (?:(?:score|mark) (?:of|at) )?[-+]?[0-2](?=\.(?:\s|$)|$)", re.I)


def _pages_read(text: str) -> str:
    """"Passages" is the analysts' word for what they were shown."""
    text = re.sub(r"\b(no|the|these) passage\b", r"\1 page read", text, flags=re.I)
    return re.sub(r"\b(the|these) passages\b", r"\1 pages read", text, flags=re.I)


def settle(answer: Answer, registry: SourceRegistry, name: str) -> Answer:
    """The last word when the analyst did not correct it: a wrong sentence goes, a half told figure is completed."""
    if answer.score is None:
        return answer
    if off_subject(answer.question_id, answer.reason):
        return Answer(question_id=answer.question_id, score=None, reason="", source_ids=[])
    reason = _OWN_MARK.sub("", _pages_read(without_ids(answer.reason, registry)))
    if wrong := {f.sentence for f in whose(reason, answer.source_ids, registry, name)} | set(nameless(reason, answer.source_ids, registry)) | set(misnamed(reason, answer.source_ids, registry)):
        reason = " ".join(s for s in _SENTENCE.split(reason.strip()) if s not in wrong)
        if not reason:
            return Answer(question_id=answer.question_id, score=None, reason="", source_ids=[])
    for change in wrong_way(reason):
        reason = reason.replace(change, "")
    for figure in wrong_basis(reason, answer.source_ids, registry):
        reason = f"{reason} The {figure}% is against the quarter before, not a year earlier."
    for written, meant in wrong_days(reason, answer.source_ids, registry):
        reason = reason.replace(written, meant)
    if cash := cash_after_loans(reason, answer.source_ids, registry):
        reason = f'{reason} The operating cash figure given is before loans were paid out; the final line is "{cash[1]}", where brackets mean cash went out.'
    return answer.model_copy(update={"reason": reason})
