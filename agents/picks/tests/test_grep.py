"""Searching pages by pattern. Free: no model here."""
import time

import pytest
from sentiment_agent.sources import SourceRegistry

from picks_agent import grep
from picks_agent.grep import OPENS, SEARCHES, SHOWN, matches, pattern_tools


def library(*texts, kinds=()):
    registry, page_kinds = SourceRegistry(), {}
    for n, text in enumerate(texts, 1):
        page = registry.add(f"file:x.pdf#page={n}", f"x.pdf, FY26, page {n}")
        registry.add_passage(page, text)
        page_kinds[page] = kinds[n - 1] if kinds else "annual_report"
    return registry, page_kinds


def test_every_line_that_matches_with_its_page():
    registry, kinds = library("Top five customers 41%\nOther", "TOP TEN CUSTOMERS 60%")
    assert matches(registry, list(kinds), r"top (five|ten) customers.*\d") == [("s1", "Top five customers 41%"), ("s2", "TOP TEN CUSTOMERS 60%")]


def test_a_sentence_broken_over_two_lines_is_found_once():
    registry, kinds = library("we depend on our top\nfive customers for sales\nend")
    assert matches(registry, list(kinds), "top five customers") == [("s1", "we depend on our top five customers for sales")]


@pytest.mark.parametrize("bad", ["(", "", "a*", "x" * 201])
def test_a_pattern_that_cannot_be_used_is_said_and_not_raised(bad):
    registry, kinds = library("a line")
    with pytest.raises(ValueError):
        matches(registry, list(kinds), bad)
    assert "cannot be used" in pattern_tools(registry, kinds, {})[0].invoke({"pattern": bad})


def test_a_runaway_pattern_is_stopped(monkeypatch):
    monkeypatch.setattr(grep, "PATTERN_SECONDS", 1.5)
    registry, kinds = library("a" * 60 + "!")
    start = time.monotonic()
    with pytest.raises(ValueError, match="too long"):
        matches(registry, list(kinds), r"^(a+)+$")
    assert time.monotonic() - start < 8


def test_lines_are_rationed_and_the_total_is_told():
    registry, kinds = library(*["debt 1\ndebt 2\ndebt 3\ndebt 4"] * 20)
    seen = {}
    text = pattern_tools(registry, kinds, seen)[0].invoke({"pattern": "debt"})
    assert text.startswith(f"80 lines on 20 pages, {SHOWN} shown.") and text.count("debt") == SHOWN and len(seen) == 9


def test_searches_and_pages_run_out():
    registry, kinds = library("debt 1", "debt 2", kinds=("annual_report", "transcript"))
    search, open_page = pattern_tools(registry, kinds, {})
    assert "s1" not in search.invoke({"pattern": "debt", "kind": "transcript"})
    said = [search.invoke({"pattern": "debt"}) for _ in range(SEARCHES)]
    assert "No searches are left" in said[-1] and "No searches" not in said[-2]
    pages = [open_page.invoke({"page_id": "[s1]"}) for _ in range(OPENS + 1)]
    assert "debt 1" in pages[OPENS - 1] and "No pages are left" in pages[OPENS] and "no such page" in open_page.invoke({"page_id": "s9"})


def test_the_writing_rules_name_no_fact_that_would_start_a_second_search():
    from picks_agent.grep import FOR_A_PERSON
    from picks_agent.knowledge import _MAIN

    assert not [m.pattern for m in _MAIN if m.search(FOR_A_PERSON)]
