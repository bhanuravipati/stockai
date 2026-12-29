"""Floors under the measured quality of the knowledge base, on real reports. Free: no model, no network.

The reports are too large for git, so a set is skipped when its company is not on this computer. The rules themselves are
tested on small pages in test_knowledge.py, test_audit.py and test_wording.py, which run anywhere.
Raise a floor when the search gets better; never lower one to make a change pass."""
import json
from pathlib import Path

import answers
import pytest
import retrieval

EVALS = Path(retrieval.__file__).parent
# defence: two companies the search was never tuned on. elsewhere: what a paid run called "not found" and another document had.
FLOORS = {"retrieval": 21, "holdout": 20, "breadth": 28, "plainwords": 25, "plainwords2": 21, "defence": 24, "elsewhere": 13}


@pytest.mark.parametrize("name", FLOORS)
def test_the_search_still_finds_the_page_with_the_answer(name):
    try:
        found, asked = retrieval.hits(name)
    except FileNotFoundError as missing:
        pytest.skip(f"the report is not on this computer: {missing.filename}")
    assert found >= FLOORS[name], f"{found} of {asked}; it was {FLOORS[name]}"


@pytest.fixture(scope="module")
def graded():
    try:
        return {r["id"]: r for r in answers.score(json.loads((EVALS / "recorded" / "haiku.json").read_text(encoding="utf-8")))}
    except FileNotFoundError as missing:
        pytest.skip(f"the report is not on this computer: {missing.filename}")


@pytest.mark.parametrize("which", ["emmvee-audit-plain", "premier-audit-plain", "emmvee-audit-opinion"])
def test_haikus_misread_audit_opinions_are_now_right(graded, which):
    assert graded[which] == {"id": which, "code": True, "verdict": "right", "grounded": True, "retrieval": True}


def test_every_quote_passed_on_is_on_its_page(graded):
    assert [i for i, r in graded.items() if not r["grounded"]] == []


def test_the_scorecard_can_tell_right_from_wrong_and_silent():
    from sentiment_agent.sources import SourceRegistry
    registry = SourceRegistry()
    page = registry.add("https://a.example/ar.pdf#page=1", "Annual Report, page 1")
    registry.add_passage(page, "Revenue was 500.5 crore in the year.")
    q = {"must": [["500\\.5"]], "mustNot": ["doubled"], "pages": [page]}
    line = f'[{page}] Annual Report, page 1: "Revenue was 500.5 crore"'
    verdict = lambda text: answers.grade(q, text, [page], registry)["verdict"]
    assert [verdict(t) for t in (line, f"It doubled.\n{line}", line.replace("500.5", "400"), "The answer is not in the passages found.")] == ["right", "wrong", "wrong", "silent"]
    assert not answers.grade(q, line.replace("500.5", "900"), [page], registry)["grounded"]


def test_good_answers_are_not_thrown_away_by_the_checks():
    """Haiku's 17 answers of 22 Dec 2026, checked again by today's code: only 2 kept their wording then."""
    recorded = json.loads((EVALS / "recorded" / "haiku-2.json").read_text(encoding="utf-8"))
    try:
        again = answers.replay(recorded)
        rows = answers.score(again)
    except FileNotFoundError as missing:
        pytest.skip(f"the report is not on this computer: {missing.filename}")
    assert sum(r["result"] in ("answered", "answered in part") for r in again) >= 16
    assert sum(r["verdict"] == "right" for r in rows) >= 16 and all(r["grounded"] for r in rows)
