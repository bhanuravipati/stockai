"""The grader of the chat's evaluation. Free."""
import json

import chatting
import pytest
from chatting import HERE, grade, grade_company, questions

from picks_agent.chat import FIXED

FACT = {"pages": ["s1"], "must": [["1,200"], ["10%"]], "mustNot": ["9,999"]}


def said(answer="", quote=""):
    return {"symbol": "AAA", "parts": [{"answer": answer, "quotes": [{"text": quote}] if quote else [], "notes": []}]}


@pytest.mark.parametrize("company, verdict", [
    (said("1,200 and 10%"), "right"), (said("1,200"), "partly"), (said("800"), "wrong"), (said("1,200, 10% and 9,999"), "wrong"),
    (said(), "silent"), (said(quote="1,200 at 10%"), "silent, shown"), (None, "dropped"),
])
def test_each_verdict(company, verdict):
    assert grade_company(FACT, company) == verdict


def test_silence_is_right_when_nothing_is_there():
    assert (grade_company({"none": True}, said()), grade_company({"none": True}, said("It is 5."))) == ("right", "wrong")


def test_two_unanswered_parts_are_still_silence():
    twice = {"symbol": "AAA", "parts": said()["parts"] * 2}
    assert (grade_company({"none": True}, twice), grade_company(FACT, twice)) == ("right", "silent")


def test_an_extra_company_and_a_wrong_fixed_sentence_count_against_it():
    q = {"about": "documents", "expect": {"AAA": FACT}}
    assert grade(q, {"message": None, "companies": [said("1,200 and 10%"), {"symbol": "BBB", "parts": []}]}) == {"AAA": "right", "BBB": "extra"}
    assert grade(q, {"message": FIXED["other"], "companies": []}) == {"AAA": "dropped"}
    assert grade({"about": "advice"}, {"message": FIXED["other"], "companies": []}) == {"message": "wrong"}


def test_the_advice_half_must_be_said_and_only_when_asked():
    reply = {"message": FIXED["advice"], "companies": [said("1,200 and 10%")]}
    q = {"about": "documents", "expect": {"AAA": FACT}}
    assert grade(q | {"adviceToo": True}, reply) == {"message": "right", "AAA": "right"}
    assert grade(q | {"adviceToo": True}, reply | {"message": None})["message"] == "wrong"
    assert grade(q, reply)["message"] == "extra"


def test_untidy_wording_is_listed():
    assert chatting.untidy({"companies": [said("It is 5 (wait, see note)."), said("Sales were 5.")]}) == ["AAA: wait"]


def test_the_two_bugs_real_users_would_have_met_are_caught():
    """Real replies: chat-1 lost a company, chat-2 asked CDSL about Groww, chat-3 is after both fixes."""
    q = next(q for q in questions() if q["id"] == "customers")
    of = lambda name: grade(q, json.loads((HERE / "recorded" / f"{name}.json").read_text(encoding="utf-8"))["customers"]["reply"])["CDSL"]  # noqa: E731
    assert (of("chat-1"), of("chat-2"), of("chat-3")) == ("dropped", "silent, shown", "right")


def test_ids_are_unique_and_every_question_can_be_graded():
    asked = questions()
    assert len({q["id"] for q in asked}) == len(asked)
    assert all((q["about"] == "documents") == bool(q["expect"]) and set(q["expect"]) <= set(q["companies"]) for q in asked)
    assert chatting.GOOD == ("right",)
