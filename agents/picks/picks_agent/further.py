"""A second look before a sentence is lost.

The checker reads an answer against the pages it cites. A true sentence with the wrong page beside it is cut, though another
page the team read proves it (Groww, 30 Dec 2026: no large dealings with related parties). So code looks for what was cut on
all the pages, and the checker judges it once more against the page found. A sentence the checker corrected was not cut.
Spec: docs/superpowers/specs/2026-12-30-fact-sheets-design.md, part 1."""
import re
from collections.abc import Callable
from dataclasses import dataclass

from sentiment_agent.contract import Answer
from sentiment_agent.health import _numbers
from sentiment_agent.sources import SourceRegistry

from . import guards
from .knowledge import _SENTENCE, Knowledge, _subject

MOST = 12  # pieces looked for in one company's report
PAGES = 2  # pages tried for each
SAME = 0.5  # share of its words in a kept piece that makes the two one statement
ON_PAGE = 0.7  # share of its words a page must have to be worth the checker's time
STILL_THERE = 0.7  # share of its words anywhere in what was kept: said already, in other sentences
FEWEST = 5  # words that name something, a figure counting as one; less says too little to look for
# Only before a word that starts a clause of its own, so that "sales, and profit" stays one piece.
_CLAUSE = re.compile(r";\s+|,\s+(?:and|but|while|though)\s+(?=(?:the|its|it|no|there|management)\b|(?-i:[A-Z]))", re.I)
_LEANS = re.compile(r"^(?:it|its|this|that|these|those|they|their|he|she|both|such|so|which)\b", re.I)  # says nothing alone
_OPEN = re.compile(r"\b(?:unknown|unclear|unconfirmed|not\s+(?:\w+\s+)?(?:found|known|settled|verified|read|given|stated|established|confirmed|on\s+the\s+pages?)|\bpages?\s+(?:I\s+could\s+)?read|could\s+not|(?:do|does|did)\s+not\s+(?:show|give|say|state))\b", re.I)

# "Its report does not discuss competition", "no market share was found", "not its own figures": about the reading, or an absence no page can prove.
_ABSENT = re.compile(r"\b(?:is|are|was|were|does|do|did|has|have)\s+not\b|\bno\b[^.]*\bfound\b|,\s+not\b", re.I)


@dataclass(frozen=True)
class Piece:
    question: str
    text: str
    first: bool  # the main fact of its answer


def pieces(reason: str) -> list[str]:
    return [p.strip(" .") for s in _SENTENCE.split(reason.strip()) for p in _CLAUSE.split(s) if p and p.strip(" .")]


def _like(piece: str, other: str) -> float:
    words = _subject(piece)
    return len(words & _subject(other)) / len(words) if words else 1.0


def cut(before: Answer, after: Answer) -> list[Piece]:
    """What the checker took out and can stand alone. Remarks on what was not found are not facts."""
    if before.score is None:
        return []
    left = pieces(after.reason) if after.score is not None else []
    gone = lambda text: not any(_like(text, k) >= SAME for k in left) and (not left or _like(text, after.reason) < STILL_THERE)  # noqa: E731
    says = lambda text: len(_subject(text)) + (1 if _numbers(text) else 0)  # noqa: E731
    return [
        Piece(before.question_id, text, n == 0) for n, text in enumerate(pieces(before.reason))
        if says(text) >= FEWEST and not _LEANS.match(text) and not _OPEN.search(text) and not _ABSENT.search(text) and gone(text)
    ]


def pages_for(piece: Piece, registry: SourceRegistry, knowledge: Knowledge, cited: list[str]) -> list[str]:
    """Pages not cited that have every figure of the piece and most of its words, close together."""
    found = []
    for p in knowledge.find([piece.text], ("any",), read=set(cited)):
        if p.page_id not in found and _numbers(piece.text) <= _numbers(p.text) and _like(piece.text, p.text) >= ON_PAGE:
            found.append(p.page_id)
    return found[:PAGES]


def wanted(before: list[Answer], after: dict[str, Answer], registry: SourceRegistry) -> list[tuple[Piece, str]]:
    """Each cut piece with a page that may prove it."""
    from .team import FORUMS, _site

    gone = [(a, p) for a in before if a.question_id != "crowd_mood" for p in cut(a, after[a.question_id])]
    if not gone:
        return []
    knowledge = Knowledge(registry, {s.id: "any" for s in registry.all() if registry.passage(s.id) and not FORUMS.search(_site(s.url))})
    return [(p, page) for a, p in gone[:MOST] for page in pages_for(p, registry, knowledge, a.source_ids)]


def look(before: list[Answer], after: dict[str, Answer], registry: SourceRegistry, judge: Callable[[list[Answer]], list[Answer]]) -> tuple[dict[str, Answer], list[dict]]:
    """The answers that get something back, and what came back. `judge` is the checker. It must pass the piece as it stands."""
    asked = wanted(before, after, registry)
    if not asked:
        return {}, []
    claims = [Answer(question_id=f"{p.question}_further{n}", score=0, reason=f"{p.text[0].upper()}{p.text[1:]}.", source_ids=[page]) for n, (p, page) in enumerate(asked)]
    judged = {a.question_id: a for a in judge(claims)}
    proven: dict[str, dict[Piece, tuple[str, str]]] = {}
    for claim, (piece, page) in zip(claims, asked):
        verdict = judged.get(claim.question_id)
        if verdict and verdict.score is not None and verdict.reason == claim.reason:
            proven.setdefault(piece.question, {}).setdefault(piece, (claim.reason, page))
    changed, back = {}, []
    whole = {a.question_id: a for a in before}
    for q, found in proven.items():
        now, said = after[q], " ".join(text for text, _ in found.values())
        if now.score is None:  # refused whole: only the main fact can bring it back, and not with a full mark
            if not any(p.first for p in found) or guards.off_subject(q, said):
                continue
            now = whole[q].model_copy(update={"score": max(-1, min(1, whole[q].score)), "reason": "", "source_ids": []})
        pages = [page for _, page in found.values()]
        changed[q] = now.model_copy(update={"reason": f"{now.reason.rstrip()} {said}".strip(), "source_ids": list(dict.fromkeys([*now.source_ids, *pages]))})
        back += [{"id": f"a:{q}", "claim": text, "sourceIds": [page]} for text, page in found.values()]
    return changed, back
