"""evals/hundred.py: a grader that passes a wrong answer would hide every mistake it is meant to count."""
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "evals"))
import hundred  # noqa: E402

GROUP = {"must": [[{"cr": 5542.0}], [{"pct": 16.6}]], "trap": [{"cr": 5100.0, "unless": "standalone"}], "pages": ["s1"]}


class Pages:
    def has(self, _):
        return True

    def passage(self, _):
        return "Revenue was 5,542 up 16.6%"


def verdict(q, said, quote='\n[s1] a.pdf, page 1: "Revenue was 5,542 up 16.6%"'):
    return hundred.grade(q, said + quote, ["s1"], Pages())["verdict"]


@pytest.mark.parametrize("said", ["₹5,542 crore", "INR 55,420 million", "Rs.5542 Cr", "₹5,54,200 lakh", "₹55.42 billion", "₹0.05542 lakh crore", "5,54,200", "55.42 INR Bn"])
def test_the_same_money_in_any_unit(said):
    assert hundred.has({"cr": 5542.0}, said)


@pytest.mark.parametrize("said", ["₹5,542 million", "₹5,642 crore", "5,542%", "₹15,542 crore"])
def test_other_money_is_not_it(said):
    assert not hundred.has({"cr": 5542.0}, said)


def test_a_rounded_percentage_counts_but_not_its_neighbour():
    assert hundred.has({"pct": 16.6}, "about 17%") and hundred.has({"pct": 16.6}, "16.6 per cent")
    assert not hundred.has({"pct": 15.5}, "16%") and not hundred.has({"pct": 16.6}, "₹16.6 crore")


def test_right_partly_wrong_and_silent():
    assert verdict(GROUP, "Revenue was ₹5,542 crore, up 16.6%.") == "right"
    assert verdict(GROUP, "Revenue was ₹5,542 crore.") == "partly"
    assert verdict(GROUP, "Revenue was ₹4,000 crore, up 3%.") == "wrong"
    assert verdict(GROUP, "Not found in the documents.", "") == "silent"


def test_a_right_quote_does_not_save_a_wrong_answer():
    assert verdict(GROUP, "Revenue fell.") == "wrong"


def test_the_parents_figure_given_as_the_groups_is_wrong():
    assert verdict(GROUP, "Revenue was ₹5,542 crore, up 16.6%; profit was ₹5,100 crore.") == "wrong"
    assert verdict(GROUP, "Revenue was ₹5,542 crore, up 16.6%; standalone it was ₹5,100 crore.") == "right"


def test_silence_is_right_only_where_the_documents_do_not_say():
    none = {"must": [], "none": True, "pages": []}
    assert verdict(none, "Not found.", "") == "right" and verdict(none, "2% is pledged.") == "wrong"


def test_luck_and_range():
    assert hundred.chance(0, 0) == 1 and hundred.chance(5, 5) == 1 and hundred.chance(9, 1) < 0.05
    low, high = hundred.likely(80, 100)
    assert (round(low, 2), round(high, 2)) == (0.71, 0.87)


def test_a_failed_call_is_not_a_wrong_answer(monkeypatch, tmp_path):
    (tmp_path / "recorded").mkdir()
    (tmp_path / "recorded" / "x.json").write_text(json.dumps([{"id": "a", "text": "", "pages": [], "result": "crashed: 529"}]), encoding="utf-8")
    monkeypatch.setattr(hundred, "HERE", tmp_path)
    monkeypatch.setattr(hundred, "questions", lambda _=None: [{"id": "a", "about": "year", "folder": "f", "question": "?", **GROUP}])
    monkeypatch.setattr(hundred.answers, "load", lambda _: (Pages(), {}))
    assert hundred.rows("x", "tune")[0]["verdict"] == "no run"


def test_the_questions_themselves():
    made = hundred.questions()
    assert len(made) == 100 and sum(q["split"] == "held" for q in made) == 30
    assert not {q["folder"] for q in hundred.questions("held")} & {q["folder"] for q in hundred.questions("tune")}
    assert all(q["kinds"] and (q["must"] or q.get("none")) for q in made)


def test_every_answer_is_on_its_page():
    if not all((ROOT / "runs" / q["folder"]).exists() for q in hundred.questions()):
        pytest.skip("the saved pages are only on the machine that made the runs")
    assert hundred.check() == []
