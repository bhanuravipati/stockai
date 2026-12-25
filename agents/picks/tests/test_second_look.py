"""An answer about something else, or none at all, gets one new search and one more try."""
import pytest
import scripted
from scripted import ScriptedModel, calls
from sentiment_agent.contract import Answer
from test_closing import COMPANY, blank, closed, pool

from picks_agent.contract import Question
from picks_agent.second_look import second_look

OWN = "Alpha Finance gold loans grew 150% to Rs 52,581 crore."
TRADE = "The gold loan market of India grew 50% in the year to March 2026."
FOUND = closed(2, "The gold loan market grew 50% in the year to March 2026.", "s2", "gold loan market of India grew 50% in the year")


@pytest.fixture(autouse=True)
def role(monkeypatch):
    monkeypatch.setitem(scripted.OTHERS, "You settle one open question", "closer")
    monkeypatch.setitem(scripted.OTHERS, "You check whether one answer", "fit")


class Web:
    def __init__(self, error=None):
        self.queries, self.read, self.error = [], [], error

    def search(self, query):
        self.queries.append(query)
        if self.error:
            raise self.error
        return [{"url": "https://www.reddit.com/r/x", "title": "Talk", "snippet": "up"}, {"url": "https://trade.example/gold", "title": "Gold loans", "snippet": "Market news"}]

    def fetch(self, url):
        self.read.append(url)
        return TRADE


def fit(*verdicts):
    return lambda messages, turn: calls(("Fit", {"about": "x", "answersQuestion": verdicts[min(turn, len(verdicts) - 1)], "search": ["gold loan market growth India"]}))


def run(verdict, closer, answer, web=None):
    m, web, log = ScriptedModel(scripts={"fit": verdict, "closer": closer}), web or Web(), []
    q = Question(id=answer.question_id, domain="impact", text="Is demand in its industry growing?")
    return second_look(COMPANY, [q], {answer.question_id: answer}, pool(OWN), {}, m, web, "2026-12-23", [], log), m, web, log


def own():
    return Answer(question_id="demand", score=1, reason=OWN, source_ids=["s1"])


def test_an_answer_about_something_else_is_replaced_after_a_new_search():
    got, m, web, log = run(fit(False, True), FOUND, own())
    assert got["demand"].score == 2 and got["demand"].source_ids == ["s2"]
    assert web.queries == ["gold loan market growth India"] and web.read == ["https://trade.example/gold"], "a forum is never opened"
    assert log[-1]["result"] == "second look: replaced"


def test_an_answer_that_fits_costs_one_call_and_no_search():
    got, m, web, _ = run(fit(True), FOUND, own())
    assert got == {} and web.queries == [] and "closer" not in m.seen


def test_the_first_answer_stays_when_nothing_better_is_proved():
    assert run(fit(False), FOUND, own())[0] == {}, "the new one is about something else too"
    assert run(fit(False, True), closed(2, "It grew 99%.", "s2", "nowhere on the page at all"), own())[0] == {}


def test_a_blank_is_searched_for():
    got, _, web, _ = run(fit(False, True), FOUND, blank("demand"))
    assert got["demand"].score == 2 and web.queries


def test_trouble_with_the_web_or_the_model_leaves_the_answers_alone():
    assert run(fit(False, True), closed(None, "", "s1", ""), own(), Web(RuntimeError("busy")))[0] == {}

    def broken(messages, turn):
        raise RuntimeError("overloaded")

    assert run(broken, FOUND, own())[0] == {}
