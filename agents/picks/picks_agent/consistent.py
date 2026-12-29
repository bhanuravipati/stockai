"""A true figure put beside the wrong thing: another quarter, or an estimate of something else. And one answer denying what another says.

The checks of a figure pass all of these, because the figure is on the page. In the run of 25 December 2026 they were half of the
faults in the answers that count: docs/superpowers/research/2026-12-25-five-new-companies.md. All by code, no AI, and a mark never changes here.
Each rule acts only when the page leaves no doubt; the rest is left as it is."""
import re

from sentiment_agent.contract import Answer
from sentiment_agent.health import _numbers
from sentiment_agent.sources import SourceRegistry

from .knowledge import _SENTENCE

_LABEL = r"Q[1-4]\s?FY\s?'?(?:20)?\d{2}"
_NUMBER = r"\d[\d,]*(?:\.\d+)?"
_BARS = re.compile(rf"((?:(?<![\w.,]){_NUMBER}\s+){{3,}})((?:{_LABEL}\s+){{2,}}{_LABEL})\b", re.I)
_AT = re.compile(rf"(?P<cur>(?:₹|Rs\.?|INR)\s*)?(?<![\d.,])(?P<n>{_NUMBER})(?P<unit>\s*(?:crores?|cr|billion|bn|million|mn|GW|MW))?\s+(?:in|for|at the end of)\s+(?P<q>{_LABEL})\b", re.I)
_TITLE = re.compile(r"order ?book|order intake|backlog|revenue|sales|profit|PAT|EBITDA|AUM|loan book|deposits|advances", re.I)

_ENDS = {"march": 1, "june": 2, "september": 3, "december": 4}
_QUARTER = re.compile(r"\bQ([1-4])[\s-]*(CY|FY)[\s'-]*(?:20)?\d{2}\b", re.I)
_NAMED_QUARTER = re.compile(
    r"\b(?:(march|june|september|december)[- ]quarter|quarter end(?:ed|ing)\s+(?:on\s+)?(?:\d{1,2}(?:st|nd|rd|th)?\s+)?(march|june|september|december)"
    r"|(?:january|april|july|october)\s?(?:-|–|to)\s?(march|june|september|december))\b", re.I)

_ESTIMATE = re.compile(r"\b(?:estimates?|consensus|forecasts?|expectations?)\b", re.I)
_AGAINST_ONE = re.compile(
    r",?\s*(?:\b(?:and|which|also)\s+)*\b(?:beat(?:ing)?|topp(?:ed|ing)|exceed(?:ed|ing)|missed|missing|above|ahead of|below)\b"
    r"[^.;]{0,60}?\b(?:estimates?|consensus|forecasts?|expectations?)\b[^.;\d]{0,25}(?P<n>\d[\d,]*(?:\.\d+)?)", re.I)
_KINDS = {
    "net interest income": re.compile(r"net interest income|\bNII\b", re.I),
    "profit": re.compile(r"\bprofits?\b|\bPAT\b|net income\b|\bearnings per share\b|\bEPS\b", re.I),
    "revenue": re.compile(r"\brevenues?\b|\bsales\b|\bturnover\b", re.I),
    "EBITDA": re.compile(r"\bEBITDA?\b|\boperating profit\b", re.I),
}


def _flat(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _key(label: str) -> str:
    return re.sub(r"[\s']|(?<=FY)20(?=\d{2})", "", label.upper())


def _value(text: str) -> float:
    return float(text.replace(",", ""))


def _charts(ids: list[str], registry: SourceRegistry):
    """Bars and their quarters where a page has exactly as many of the one as of the other, side by side, in order of time."""
    for i in ids:
        text = _flat(registry.passage(i))
        for m in _BARS.finditer(text):
            bars, labels = m[1].split(), [_key(x) for x in re.findall(_LABEL, m[2], re.I)]
            if len(bars) == len(labels) == len(set(bars)) and labels == sorted(labels, key=lambda q: (q[-2:], q[1])):
                yield dict(zip(labels, bars)), text[max(0, m.start() - 160) : m.end() + 60]


def misread_bars(reason: str, ids: list[str], registry: SourceRegistry) -> list[tuple[str, str]]:
    """Sentences that give a bar of a chart to another quarter, and what the chart says."""
    found, charts = [], list(_charts(ids, registry))
    for sentence in _SENTENCE.split(reason.strip()):
        said = list(_AT.finditer(sentence))
        for chart, around in charts:
            by_value = {_value(v): q for q, v in chart.items()}
            topics = {t.lower() for t in _TITLE.findall(sentence)}
            wrong = [m for m in said if _key(m["q"]) in chart and by_value.get(_value(m["n"]), _key(m["q"])) != _key(m["q"])]
            if not wrong or not topics & {t.lower() for t in _TITLE.findall(around)}:
                continue
            quarters = {q for m in said for q in (_key(m["q"]), by_value.get(_value(m["n"]))) if q in chart}
            cur, unit = wrong[0]["cur"] or "", wrong[0]["unit"] or ""
            rows = [f"{cur}{v}{unit} for {q[:2]} {q[2:]}" for q, v in chart.items() if q in quarters]
            found.append((sentence, f"The chart gives {', '.join(rows[:-1])} and {rows[-1]}."))
            break
    return found


def misdated(reason: str, ids: list[str], registry: SourceRegistry) -> list[tuple[str, str]]:
    """A quarter named in a sentence whose figures stand only on a page about another quarter."""
    found = []
    for sentence in _SENTENCE.split(reason.strip()):
        named = list(_QUARTER.finditer(sentence))
        figures = {f for f in _numbers(_QUARTER.sub(" ", sentence)) if f % 1}
        if len(named) != 1 or not figures:
            continue
        end = (int(named[0][1]) - 1 + (named[0][2].upper() == "FY")) % 4 + 1
        holders = [t for t in map(_flat, map(registry.passage, ids)) if figures & _numbers(t)]
        months = [{next(filter(None, m)).lower() for m in _NAMED_QUARTER.findall(t)} for t in holders]
        # Every page with the figure has to speak of one and the same other quarter, and none may name the quarter as the answer does.
        if months and all(len(m) == 1 for m in months) and len(set.union(*months)) == 1 and not any(_key_in(named[0][0], t) for t in holders):
            month = next(iter(months[0]))
            if _ENDS[month] != end:
                found.append((sentence, sentence.replace(named[0][0], f"{month.capitalize()} quarter")))
    return found


def _key_in(label: str, text: str) -> bool:
    plain = lambda s: re.sub(r"[\s'-]", "", s).upper().replace("Y20", "Y")  # noqa: E731
    return plain(label) in {plain(m[0]) for m in _QUARTER.finditer(text)}


def _kinds(text: str) -> set[str]:
    return {k for k, pattern in _KINDS.items() if pattern.search(text)}


def other_estimate(reason: str, ids: list[str], registry: SourceRegistry) -> list[tuple[str, str, str]]:
    """A figure held against an estimate the page gives for something else: the sentence, what is left of it, and the page's words."""
    found = []
    for sentence in _SENTENCE.split(reason.strip()):
        m = _AGAINST_ONE.search(sentence)
        if not m or not (mine := _kinds(sentence[: m.start()])):
            continue
        for i in ids:
            lines = _SENTENCE.split(_flat(registry.passage(i)))
            at = next((n for n, s in enumerate(lines) if _ESTIMATE.search(s) and _value(m["n"]) in _numbers(s)), None)
            if at is None:
                continue
            quote = lines[at] if _kinds(lines[at]) else " ".join(lines[max(0, at - 1) : at + 1])
            quote = quote.rsplit("» ", 1)[-1]  # the text of a link before it
            theirs = _kinds(quote)
            if theirs and not theirs & mine and len(quote) <= 420:
                found.append((sentence, sentence[: m.start()].rstrip(" ,.") + ".", quote))
            break
    return found


def problems(answer: Answer, registry: SourceRegistry) -> list[str]:
    """What the analyst is asked to correct."""
    q, given = answer.question_id, (answer.reason, answer.source_ids, registry)
    return [
        *(f"{q}: a figure stands under the wrong quarter. {right} Correct it, and any growth you worked out from it" for _, right in misread_bars(*given)),
        *(f'{q}: the page gives that figure for another quarter. It should read: "{right}" Use a newer figure if you have one' for _, right in misdated(*given)),
        *(f'{q}: that estimate is not of {" or ".join(sorted(_kinds(left)))}. The page says: "{quote}" Compare like with like' for _, left, quote in other_estimate(*given)),
    ]


def fix(answer: Answer, registry: SourceRegistry) -> Answer:
    """The last word when the analyst did not correct it. Safe to repeat."""
    if answer.score is None:
        return answer
    reason, ids = answer.reason, answer.source_ids
    for find in (misread_bars, misdated):
        for wrong, right in find(reason, ids, registry):
            reason = reason.replace(wrong, right)
    for wrong, left, quote in other_estimate(reason, ids, registry):
        reason = reason.replace(wrong, f'{left} On expectations a page says: "{quote}"')
    return answer if reason == answer.reason else answer.model_copy(update={"reason": reason})


ELSEWHERE = "But elsewhere in this report:"
_NONE_OF = r"\b(?:no|not|without)\b"
_COMING = re.compile(r"\bFY\s?'?(?:20)?(\d{2})\b", re.I)
# What is denied, and the sentence that shows it is there after all.
_DENIALS = [
    # Said of the whole company. "No contract value was given" after a project is about that project only.
    (re.compile(r"^No(?:\s+(?:specific|new|clear))*\s+(?:contract|order|deal) (?:values?|sizes?|wins?|figures?) (?:was|were) found\b", re.I),
     re.compile(r"\b(?:order intake|order inflows?|orders? (?:worth|of)|deal wins?|TCV)\b[^.;]{0,40}(?:US\$|\$|₹|\bRs\.?|\bINR)\s*\d", re.I)),
    (re.compile(rf"{_NONE_OF}(?:\s+(?:any|clear|explicit|specific|numeric|numerical|give|given))*\s+targets?\b", re.I),
     re.compile(r"^(?:The company|The group|The bank|Management|It|(?:The )?[A-Z]\w+ (?:JV|joint venture))\s+(?:has |is )?(?:targets?|targeting|guid\w+)\b[^.;]{0,30}\d[\d.]*\s?%[^.;]{0,30}\b(?:revenue|sales|profit|margin|growth|loan)", re.I)),
    # "Its only target is order wins", when another answer has the growth it expects.
    (re.compile(r"\bonly\s+(?:\w+\s+){0,2}(?:targets?|guidance)\b", re.I),
     re.compile(r"^(?:The company|The group|The bank|Management|It)\s+expects?\b[^.;\d]{0,40}\b(?:revenue|sales|profit|margins?|growth)\b[^.;\d]{0,40}\d[\d.]*(?:\s?[-–]\s?\d[\d.]*)?\s?%", re.I)),
]


def denied(answers: list[dict]) -> list[dict]:
    """The answers, where one says something was not found, with the words of the answer that has it."""
    scored = [a for a in answers if a["score"] is not None]
    changed = {}
    for a in scored:
        if ELSEWHERE in a["reason"]:
            continue
        for no, yes in _DENIALS:
            denial = next((s for s in _SENTENCE.split(a["reason"]) if no.search(s) and not re.search(r"\b(?:earlier|past|previous)\b", s, re.I)), None)
            if not denial:
                continue
            years = set(_COMING.findall(_QUARTER.sub(" ", denial)))  # "(Q2 FY27 call)" says when it was said, not for which year
            line, by = next(((s.strip(), b) for b in scored if b is not a for s in _SENTENCE.split(b["reason"]) if yes.search(s) and (not years or years & set(_COMING.findall(s)))), (None, None))
            if line and line not in a["reason"]:
                changed[a["questionId"]] = {**a, "reason": f'{a["reason"].rstrip()} {ELSEWHERE} "{line}"', "sourceIds": list(dict.fromkeys([*a["sourceIds"], *by["sourceIds"]]))}
                break
    return [changed.get(a["questionId"], a) for a in answers]
