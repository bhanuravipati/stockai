"""Whether code proves the right figures of a reader's answer and refuses the wrong ones. Free: no AI.

Replays the answers saved in runs/ of which a part was left out, and a copy of each in which one figure is swapped for
another of the same pages, and one in which a year is moved. Run from `agents/picks`: .venv/Scripts/python evals/proof.py [--show]
"""
import json
import random
import re
import sys
from pathlib import Path

from sentiment_agent.sources import SourceRegistry

from picks_agent import knowledge as K

RUNS = Path(__file__).resolve().parent.parent / "runs"
_FIGURE = re.compile(r"\d[\d,]*(?:\.\d+)?")


def answers():
    seen = set()
    for file in sorted(RUNS.glob("*/*/team.json")):
        try:
            kinds = json.loads((file.parent / "documents" / "pages.json").read_text(encoding="utf-8"))
        except OSError:
            continue
        asks = [a for a in json.loads(file.read_text(encoding="utf-8")).get("asks", []) if a.get("leftOut") and a["pages"] and all(p in kinds for p in a["pages"])]
        registry = SourceRegistry.load(json.loads((file.parent / "sources.json").read_text(encoding="utf-8"))) if asks else None
        for a in asks:
            if a["leftOut"]["answer"] not in seen:
                seen.add(a["leftOut"]["answer"])
                yield registry, a["pages"], a["leftOut"]["answer"]


def passages(registry, pages):
    return [K.Passage(p.page_id, p.title, registry.passage(page)) for page in pages for p in K.passages_of(registry, page)[:1]]


def kept(registry, shown, answer: str) -> tuple[list[str], list[str]]:
    """The sentences with a figure that pass, and those that do not. The reader's own quotes were not saved, so code finds the first."""
    figures = K._figures_and_dates(K._NAMED.sub(" ", answer))[0]
    first = K._line_for(figures, answer, shown, set())
    sentences = [s for s in K._SENTENCE.split(answer.strip()) if K._figures_and_dates(K._NAMED.sub(" ", s))[0]]
    if not first:
        return [], sentences
    text = K.check(registry, shown, K.Found(found=True, answer=answer, quotes=[first]), {})[0]
    return [s for s in sentences if s in text], [s for s in sentences if s not in text]


def swapped(shown, sentence: str, chance: random.Random) -> str | None:
    """The sentence with one figure replaced by another of the same size and form from the same pages."""
    dates = [m.span() for m in [*K._DATE.finditer(sentence), *K._NAMED.finditer(sentence)]]
    spots = [m for m in _FIGURE.finditer(sentence) if not any(a <= m.start() < b for a, b in dates) and len(m[0].strip(",")) > 2]
    if not spots:
        return None
    spot = chance.choice(spots)
    form = lambda t: (len(re.sub(r"\D", "", t.split(".")[0])), "." in t)  # noqa: E731
    others = sorted({m[0].strip(",") for p in shown for m in _FIGURE.finditer(p.text) if form(m[0].strip(",")) == form(spot[0].strip(","))} - set(_FIGURE.findall(sentence)))
    return sentence[: spot.start()] + chance.choice(others) + sentence[spot.end():] if others else None


_YEAR = re.compile(r"\b(FY\s?'?)(\d\d)\b(?!-)|\b(20)(\d\d)\b(?![-,.]\d)")


def misdated(sentence: str, chance: random.Random) -> str | None:
    """The sentence with one year moved by one to three years, to one it does not name."""
    spots = list(_YEAR.finditer(sentence))
    if not spots:
        return None
    m = chance.choice(spots)
    old = int(m[2] or m[4])
    others = [y for y in range(old - 3, old + 4) if not re.search(rf"(?:FY\s?'?|20|-){y}\b", sentence)]
    return f"{sentence[: m.start()]}{m[1] or m[3]}{chance.choice(others)}{sentence[m.end():]}" if others else None


def main(show: bool) -> None:
    chance = random.Random(7)
    good = bad = tried = fooled = years = late = 0
    for registry, pages, answer in answers():
        shown = passages(registry, pages)
        yes, no = kept(registry, shown, answer)
        good, bad = good + len(yes), bad + len(no)
        if show:
            print("\n".join([*(f"KEPT  {s[:300]}" for s in yes), *(f"LEFT  {s[:300]}" for s in no)]))
        for sentence in [*yes, *no]:
            if wrong := swapped(shown, sentence, chance):
                tried += 1
                fooled += bool(kept(registry, shown, wrong)[0])
            if wrong := misdated(sentence, chance):
                years += 1
                late += bool(kept(registry, shown, wrong)[0])
    print(f"sentences kept {good} of {good + bad} ({good / (good + bad):.0%}); wrong figures let through {fooled} of {tried} ({fooled / tried:.0%}); wrong years {late} of {years} ({late / years:.0%})")


if __name__ == "__main__":
    main("--show" in sys.argv)
