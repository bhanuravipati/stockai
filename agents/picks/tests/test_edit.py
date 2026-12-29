"""The last reader starts from the analysts' draft: it may only improve it, and must prove what it changes."""
import pytest
import scripted
from scripted import ScriptedModel, calls
from sentiment_agent.contract import Answer
from test_closing import COMPANY, PLAN, blank, pool

from picks_agent.closing import MARKS, WORDS
from picks_agent.contract import Question
from picks_agent.edit import HOLDS, edit

OLD = Answer(question_id="vision", score=2, reason="The company has a plan.", source_ids=["s1"])
QUOTE = "Project PACE targets 8-20% lower operating cost"
NEW = {"keep": False, "score": 1, "reason": "Project PACE targets 8-20% lower operating cost.", "quotes": [{"pageId": "s1", "text": QUOTE}]}


@pytest.fixture(autouse=True)
def roles(monkeypatch):
    monkeypatch.setitem(scripted.OTHERS, "You finish one answer", "editor")
    monkeypatch.setitem(scripted.OTHERS, "You compare two answers", "judge")


def run(edited, winner=None, draft=OLD, registry=None):
    """`winner` picks from the judge's prompt: the text of the answer it prefers."""
    def judge(messages, turn):
        text = messages[-1].text
        first = text.index("Answer A")
        second = text.index("Answer B")
        return calls(("Better", {"better": "same" if winner is None else "A" if first < text.index(winner) < second else "B"}))

    m = ScriptedModel(scripts={"editor": edited if callable(edited) else lambda messages, turn: calls(("Edited", edited)), "judge": judge})
    log = []
    asks = [Question(id="vision", domain="growth", text="Is there a plan?")]
    return m, edit(COMPANY, asks, {"vision": draft}, registry or pool(PLAN), {}, m, "2026-12-23", [], log), log


def test_a_proven_change_that_wins_both_ways_round_replaces_the_draft():
    m, got, _ = run(NEW, "Project PACE")
    assert got["vision"].score == 1 and len(m.seen["judge"]) == 2
    prompt = " ".join(x.text for x in m.seen["editor"][0])
    assert "The company has a plan." in prompt and MARKS["vision"] in prompt and HOLDS["vision"] in prompt


@pytest.mark.parametrize("edited,winner", [
    ({"keep": True}, "Project PACE"),
    ({**NEW, "score": None}, "Project PACE"),  # giving up never empties an answer
    ({**NEW, "reason": "It targets 95% lower cost."}, "95%"),  # a figure no page has
    (NEW, "The company has a plan."),  # the draft is better
    (NEW, None),  # no better than the draft
])
def test_otherwise_the_draft_stays(edited, winner):
    assert run(edited, winner)[1] == {}


def test_a_judge_that_only_likes_the_first_place_changes_nothing():
    m = ScriptedModel(scripts={"editor": lambda *_: calls(("Edited", NEW)), "judge": lambda *_: calls(("Better", {"better": "A"}))})
    asks = [Question(id="vision", domain="growth", text="Is there a plan?")]
    assert edit(COMPANY, asks, {"vision": OLD}, pool(PLAN), {}, m, "2026-12-23", [], []) == {}


def test_a_blank_takes_any_proven_answer_and_needs_no_judge():
    m, got, _ = run(NEW, draft=blank("vision"))
    assert got["vision"].score == 1 and "judge" not in m.seen


def test_the_pages_of_the_draft_are_shown_though_the_search_would_miss_them():
    registry = pool(*[f"Our long-term strategy number {n}." for n in range(20)], "Nothing in common 77 crore.")
    m, _, _ = run({"keep": True}, draft=OLD.model_copy(update={"source_ids": ["s21"]}), registry=registry)
    assert "Nothing in common 77 crore." in " ".join(x.text for x in m.seen["editor"][0])


def test_a_failed_call_leaves_the_draft():
    def broken(messages, turn):
        raise RuntimeError("overloaded")
    _, got, log = run(broken)
    assert got == {} and "failed" in log[0]["result"]


def test_every_question_with_fixed_words_says_what_a_full_answer_holds():
    assert set(HOLDS) == set(WORDS)


@pytest.mark.parametrize("reason,left", [
    ("The draft misses the plan. Project PACE targets 8-20% lower operating cost. The score is 1 because it is dated.", "Project PACE targets 8-20% lower operating cost."),
    ("Project PACE targets 8-20% lower operating cost. A full answer should name the year.", "Project PACE targets 8-20% lower operating cost."),
])
def test_talk_of_the_draft_and_the_marking_never_reaches_the_reader(reason, left):
    """41 of 67 answers of a paid test had some."""
    assert run({**NEW, "reason": reason}, "Project PACE")[1]["vision"].reason == left


def test_an_answer_that_only_talks_of_the_draft_is_no_answer():
    assert run({**NEW, "reason": "The draft gives 8-20% lower operating cost, but not the year."}, "8-20%")[1] == {}
