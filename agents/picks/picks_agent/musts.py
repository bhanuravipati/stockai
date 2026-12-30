"""What an answer must hold when the company's own documents have it. By code, no AI.

In 85 failed answers that could be compared, the team had read the page 72 times and left the fact out (evals/why.py).
A part is asked for only when a page has it. The analyst is told once, with the line; what is still left out is quoted
beside the answer at the end. Only wording that reports share is read here, and a mark never changes."""
import re
from collections.abc import Callable
from dataclasses import dataclass

from sentiment_agent.contract import Answer
from sentiment_agent.sources import SourceRegistry

from .knowledge import _SENTENCE

MOST = 300  # characters of a line quoted beside an answer
_BY_PROMOTERS = r"\bby\s+(?:the\s+|our\s+|its\s+)?promoters?\b"
_NO_PLEDGE = re.compile(
    rf"[^.]*\bno\s+pledg(?:e|ing)\b[^.]{{0,80}}?{_BY_PROMOTERS}[^.,]*"
    rf"|\bnone\s+of\s+the\s+(?:equity\s+)?shares\s+held\s+{_BY_PROMOTERS}[^.]{{0,60}}?\b(?:pledged|encumbered)\b[^.]*", re.I)
# The form every listed company files. "Yes" sends the question to the reader.
_FORM = re.compile(r"whether\s+any\s+shares\s+held\s+by\s+promoters\s+are\s+(?:pledged?\b[^?]{0,40}|encumbered\s+under\s+\W?pledge\W?)\s*\?\s*(yes|no)\b", re.I)
_NO_DEALINGS = re.compile(
    r"\b(?:there\s+(?:are|were|have\s+been|was)\s+no|(?:the\s+)?company\s+(?:did\s+not\s+enter\s+into|(?:has|had)\s+not\s+entered\s+into)\s+any)"
    r"\s+material(?:ly)?\s+(?:significant\s+)?related[\s-]+party\s+transactions?\b[^.]*", re.I)


@dataclass(frozen=True)
class Line:
    page: str
    text: str


def _own(registry: SourceRegistry, kinds: dict[str, str]):
    """The company's own pages, as running text."""
    for page in kinds if isinstance(kinds, dict) else ():
        if registry.has(page):
            yield page, re.sub(r"\s+", " ", registry.passage(page))


def _tidy(text: str) -> str:
    text = re.sub(r"^.*:\s(?=[A-Z])", "", text.strip())  # a heading printed before the sentence
    return text if len(text) <= MOST else f"{text[:MOST].rsplit(' ', 1)[0]}…"


def no_pledge(registry: SourceRegistry, kinds: dict[str, str]) -> Line | None:
    """The line that says the promoters pledged no shares. None when nothing says so, or when two papers disagree."""
    found = None
    for page, text in _own(registry, kinds):
        form = _FORM.search(text)
        if form and form[1].lower() == "yes":
            return None
        if hit := _NO_PLEDGE.search(text) or form:
            found = found or Line(page, _tidy(hit[0]))
    return found


def no_large_dealings(registry: SourceRegistry, kinds: dict[str, str]) -> Line | None:
    """The company's own statement that it made no large deals with related parties."""
    return next((Line(page, _tidy(hit[0])) for page, text in _own(registry, kinds) if (hit := _NO_DEALINGS.search(text))), None)


@dataclass(frozen=True)
class Part:
    name: str
    said: re.Pattern  # what an answer that has it would say
    line: Callable[[SourceRegistry, dict[str, str]], Line | None]


GOVERNANCE = (
    Part("promoters' pledged shares", re.compile(r"pledg|encumb", re.I), no_pledge),
    Part("dealings with related parties", re.compile(r"related[\s-]part", re.I), no_large_dealings),
)
_OPEN = re.compile(r"\b(?:unknown|unclear|unsettled|not\s+(?:\w+\s+)?(?:found|known|settled|verified|read|seen|established)|could\s+not|no\s+[^.]{0,30}(?:figure|data|number)s?)\b", re.I)
_CASH, _PROFIT = re.compile(r"\bcash\b", re.I), re.compile(r"\bprofits?\b|\bPAT\b|\bloss(?:es)?\b|\bearnings\b|\bnet income\b", re.I)
_CASH_ROW = re.compile(r"\bcash\s+(?:flows?\s+)?(?:generated\s+|used\s+)?(?:from|in|\(used in\))[^|\n]{0,30}operati", re.I)
_PROFIT_ROW = re.compile(r"\bprofit\s+(?:after\s+tax|for\s+the\s+(?:year|period))\b", re.I)
_RESULTS = re.compile(r"\b(?:profits?|PAT|revenue|sales|income|results|earnings)\b", re.I)
_LATEST = re.compile(r"\b(?:profit|PAT|revenue)\b[^.]{0,80}\bquarter\b|\bquarter\b[^.]{0,80}\b(?:profit|PAT|revenue)\b", re.I)


def _left_out(answer: Answer, registry: SourceRegistry, kinds: dict[str, str]) -> list[tuple[Part, Line]]:
    """Parts of the answer on governance that are missing or called unknown, though a page has them."""
    if answer.question_id != "governance" or answer.score is None:
        return []
    sentences = _SENTENCE.split(answer.reason)
    missing = [p for p in GOVERNANCE if not any(p.said.search(s) and not _OPEN.search(s) for s in sentences)]
    return [(p, line) for p in missing if (line := p.line(registry, kinds))]


def notes(answer: Answer, registry: SourceRegistry, kinds: dict[str, str]) -> list[str]:
    """What the analyst is asked to put in."""
    rows = [f'{answer.question_id} must also say what is known of the {part.name}. A page has it: "{line.text}" [{line.page}]' for part, line in _left_out(answer, registry, kinds)]
    if answer.score is None or not isinstance(kinds, dict):
        return rows
    texts = lambda *wanted: (registry.passage(p) for p, kind in kinds.items() if kind in wanted and registry.has(p))  # noqa: E731
    if answer.question_id == "cash_backed":
        if not _PROFIT.search(answer.reason) and any(map(_PROFIT_ROW.search, texts("annual_report"))):
            rows.append("cash_backed must give the profit beside the cash, from the same accounts and year. The annual report has it")
        elif not _CASH.search(answer.reason) and any(map(_CASH_ROW.search, texts("annual_report"))):
            rows.append("cash_backed must give the cash from operations beside the profit, from the same accounts and year. The annual report has it")
    if answer.question_id == "news_flow" and not _RESULTS.search(answer.reason) and any(map(_LATEST.search, texts("transcript", "presentation", "results_file"))):
        rows.append("news_flow must weigh the latest quarter's results too, as they are large news. The company's call or slides have them")
    return rows


def add(answer: Answer, registry: SourceRegistry, kinds: dict[str, str]) -> Answer:
    """The page's own words beside an answer that still leaves them out. Safe to repeat."""
    if not (found := _left_out(answer, registry, kinds)):
        return answer
    settled = [part for part, _ in found]
    kept = []
    for sentence in _SENTENCE.split(answer.reason.strip()):
        about = [p for p in GOVERNANCE if p.said.search(sentence)]
        if _OPEN.search(sentence) and about and not re.search(r"\baudit|\bopinion|\d", sentence, re.I):
            if still := [p.name for p in about if p not in settled]:
                # Only what is still open stays said.
                kept.append(sentence if len(still) == len(about) else f"{'Related-party dealings remain' if 'related' in still[0] else 'Promoter pledges remain'} unknown.")
            continue
        kept.append(sentence)
    said = [f'On {part.name}, the company says: "{line.text}".' for part, line in found]
    return answer.model_copy(update={"reason": " ".join([*kept, *said]), "source_ids": list(dict.fromkeys([*answer.source_ids, *(line.page for _, line in found)]))})
