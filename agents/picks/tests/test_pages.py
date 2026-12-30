"""The 260 questions of evals/pages.json: the key stays true, and the search never finds fewer. Free, about 15 seconds."""
import json
from collections import Counter
from pathlib import Path

import pytest

from evals import pages

ROWS = pages.read(pages.HERE / "pages.json")
FLOOR = {"tune": 105, "held": 77, "fresh": 48}  # questions whose right line reaches the reader: one below what was measured on 30 Dec 2026


def test_every_question_is_whole():
    assert len(ROWS) == len({r["id"] for r in ROWS}) == 260
    assert Counter(r["split"] for r in ROWS) == {"tune": 113, "held": 92, "fresh": 55}
    assert all(r["question"].endswith("?") and "{" not in r["question"] and r["line"] and r["page"] for r in ROWS)
    companies = {s: {r["symbol"] for r in ROWS if r["split"] == s} for s in FLOOR}
    assert not companies["tune"] & (companies["held"] | companies["fresh"]), "a held-back company must not be tuned on"


def test_the_search_still_finds_the_pages():
    rows = [r for r in ROWS if (Path(pages.ROOT) / r["folder"] / "sources.json").exists()]
    if len(rows) < len(ROWS):
        pytest.skip("the companies' documents are only on the computer that ran them")
    assert pages.wrong_key(rows) == []
    found = Counter(r["split"] for r in pages.judge(rows) if r["shown"])
    assert all(found[s] >= n for s, n in FLOOR.items()), json.dumps(found)
