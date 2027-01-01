"""The closing step: what any analyst read is pooled, and each question left blank is asked once more of the whole pool."""
import scripted
from scripted import ScriptedModel, calls
from sentiment_agent.contract import Answer
from sentiment_agent.sources import SourceRegistry

import pytest

from picks_agent.closing import MARKS, WORDS, close
from picks_agent.contract import CompanyInput, Question

NAME = "Alpha Finance Limited"
COMPANY = CompanyInput.model_validate({"symbol": "ALPHA", "exchange": "NSE", "name": NAME, "sector": "Financial Services", "industry": None, "evidence": [], "headlines": []})
NOTICE = "Alpha Finance faces a show-cause notice over a tax penalty of Rs 9,292 crore. The high court has stayed the proceedings."
PLAN = "Management said Project PACE targets 8-20% lower operating cost over the next two to three years as part of its long-term strategy."


@pytest.fixture(autouse=True)
def role(monkeypatch):
    monkeypatch.setitem(scripted.OTHERS, "You settle one open question", "closer")


def blank(qid):
    return Answer(question_id=qid, score=None, reason="", source_ids=[])


def pool(*texts):
    registry = SourceRegistry()
    for n, text in enumerate(texts, 1):
        registry.add_passage(registry.add(f"https://a.example/{n}", f"Page {n}"), text)
    return registry


def closed(score, reason, page, text):
    return lambda messages, turn: calls(("Closed", {"score": score, "reason": reason, "quotes": [{"pageId": page, "text": text}]}))


def run(play, registry, answers, *qids):
    m = ScriptedModel(scripts={"closer": play})
    questions = [Question(id=q, domain="growth", text=f"Is {q} good?") for q in qids]
    return m, close(COMPANY, questions, answers, registry, {}, m, "2026-12-23", [], [])


def test_a_blank_is_settled_from_a_page_another_analyst_opened():
    m, got = run(closed(1, "Project PACE targets 8-20% lower operating cost.", "s1", "Project PACE targets 8-20% lower operating cost"), pool(PLAN), {"vision": blank("vision")}, "vision")
    assert got["vision"].score == 1 and got["vision"].source_ids == ["s1"]
    prompt = " ".join(x.text for x in m.seen["closer"][0])
    assert "PACE" in prompt and MARKS["vision"] in prompt


@pytest.mark.parametrize("reason,page,text", [
    ("It targets 95% lower cost.", "s1", "Project PACE targets 8-20% lower operating cost"),  # a figure no page has
    ("It has a plan.", "s1", "Project PACE will double profit in three years"),  # a quote no page has
    ("It has a plan.", "s9", "Project PACE targets 8-20% lower operating cost"),  # a page never shown
])
def test_what_the_pages_do_not_say_leaves_it_blank(reason, page, text):
    _, got = run(closed(2, reason, page, text), pool(PLAN), {"vision": blank("vision")}, "vision")
    assert got == {}


def test_answered_questions_and_the_crowd_are_left_alone():
    done = Answer(question_id="vision", score=1, reason="A plan.", source_ids=["s1"])
    m, got = run(closed(1, "x", "s1", "x"), pool(PLAN), {"vision": done, "crowd_mood": blank("crowd_mood")}, "vision", "crowd_mood")
    assert got == {} and "closer" not in m.seen


def test_an_open_matter_reopens_the_question_on_conduct():
    """A paid run answered it with a Rs 3.10 lakh fine while the notice stood on a page another analyst had read."""
    fines = Answer(question_id="clean_record", score=0, reason="A fine of Rs 3.10 lakh.", source_ids=["s1"])
    reason = "A tax notice proposes a penalty of Rs 9,292 crore, and the high court has stayed it."
    m, got = run(closed(-1, reason, "s1", "show-cause notice over a tax penalty of Rs 9,292 crore"), pool(NOTICE), {"clean_record": fines}, "clean_record")
    assert got["clean_record"].score == -1 and "3.10 lakh" in " ".join(x.text for x in m.seen["closer"][0])
    _, kept = run(closed(0, "Only small fines.", "s1", "The high court has stayed the proceedings"), pool(NOTICE), {"clean_record": fines}, "clean_record")
    assert kept == {}, "an answer that still leaves the matter out does not replace the first"


def test_one_failed_call_costs_only_its_question():
    def play(messages, turn):
        if "vision" in messages[-1].text:
            raise RuntimeError("overloaded")
        return closed(1, "Project PACE, an investment, targets 8-20% lower cost.", "s1", "Project PACE targets 8-20% lower operating cost")(messages, turn)

    _, got = run(play, pool(PLAN + " Capacity expansion is on track."), {"vision": blank("vision"), "expansion": blank("expansion")}, "vision", "expansion")
    assert list(got) == ["expansion"]


def test_every_question_the_web_app_asks_has_fixed_words_and_marks():
    import re
    from pathlib import Path
    web = Path(__file__).resolve().parents[3] / "lib"
    ids = set(re.findall(r'\{ id: "(\w+)", (?:domain|segment)', (web / "picks" / "questions.ts").read_text(encoding="utf-8") + (web / "portfolio" / "segments.ts").read_text(encoding="utf-8")))
    assert len(ids) == 18 and ids == set(WORDS) == set(MARKS)


def test_a_figure_on_another_page_it_was_shown_brings_that_page_along():
    target = "Guidance: assets are to reach Rs 50,000 crore this year."
    _, got = run(closed(1, "It targets 8-20% lower cost and Rs 50,000 crore of assets.", "s1", "Project PACE targets 8-20% lower operating cost"), pool(PLAN, target), {"vision": blank("vision")}, "vision")
    assert got["vision"].source_ids == ["s1", "s2"]


def test_the_repo_rate_is_marked_once():
    assert "repo rate" in MARKS["policy"] and "repo rate" in MARKS["india"]


def test_news_that_leaves_out_a_claim_large_enough_to_sink_the_company_is_reopened():
    """Three of six runs told of a tax notice for Rs 9,292 crore under conduct and not in the news."""
    news = Answer(question_id="news_flow", score=1, reason="A capital raise was approved.", source_ids=["s1"])
    conduct = Answer(question_id="clean_record", score=-1, reason="A tax notice proposes a penalty of Rs 9,292 crore.", source_ids=["s1"])
    reason = "A tax notice proposes a penalty of Rs 9,292 crore, which outweighs an approved capital raise."
    m, got = run(closed(-1, reason, "s1", "show-cause notice over a tax penalty of Rs 9,292 crore"), pool(NOTICE), {"news_flow": news, "clean_record": conduct}, "news_flow", "clean_record")
    assert list(got) == ["news_flow"] and got["news_flow"].score == -1
    small = pool(NOTICE.replace("9,292", "40"))
    told = conduct.model_copy(update={"reason": "A tax notice proposes a penalty of Rs 40 crore."})
    m, got = run(closed(-1, reason, "s1", "x"), small, {"news_flow": news, "clean_record": told}, "news_flow", "clean_record")
    assert got == {} and "closer" not in m.seen, "a smaller one belongs under conduct alone"


def test_a_reader_that_never_gives_its_answer_costs_only_its_question():
    """It crashed the whole step: the reader stopped at its limit without calling the tool."""
    def play(messages, turn):
        if "Is vision good" in str(messages):
            return calls(("Closed", {"score": 9}))  # refused each time, until its calls run out
        return closed(1, "Project PACE, an investment, targets 8-20% lower cost.", "s1", "Project PACE targets 8-20% lower operating cost")(messages, turn)

    _, got = run(play, pool(PLAN + " Capacity expansion is on track."), {"vision": blank("vision"), "expansion": blank("expansion")}, "vision", "expansion")
    assert list(got) == ["expansion"]


def shown_pages(m):
    import re
    return set(re.findall(r"\[(s\d+)\]\n", " ".join(x.text for x in m.seen["closer"][0])))


def test_the_reader_gets_twelve_pages_of_a_kind_and_not_seven():
    """evals/retriever.py: the right page was found but stood just below the seventh place."""
    m, _ = run(closed(None, "", "s1", "x"), pool(*[f"Our long-term strategy number {n}." for n in range(20)]), {"vision": blank("vision")}, "vision")
    assert len(shown_pages(m)) == 12


def test_the_question_itself_is_searched_too():
    """The fixed words are general; the question may hold the very word a page uses."""
    m = ScriptedModel(scripts={"closer": closed(None, "", "s1", "x")})
    asks = [Question(id="vision", domain="growth", text="Where does the zeppelin business go?")]
    close(COMPANY, asks, {"vision": blank("vision")}, pool("Zeppelin sales will treble."), {}, m, "2026-12-23", [], [])
    assert shown_pages(m) == {"s1"}


RESULTS = "Quarter profit was Rs 160 crore against Rs 200 crore a year earlier. A customs demand of Rs 6,171.53 lakh is pending."
QUOTE = "Quarter profit was Rs 160 crore against Rs 200 crore a year earlier"


@pytest.mark.parametrize("reason", [
    "Profit fell from Rs 200 crore to Rs 160 crore, down 20%.",  # follows from two printed figures
    "A demand of Rs 6,171.53 lakh (about Rs 61.7 crore) is pending.",  # the same amount in another unit
    "Over the last 90 days profit fell to Rs 160 crore.",  # the question's own words
    "Profit fell to Rs 160 crore, small beside sales of Rs 6,102 crore.",  # a figure we gave the reader
])
def test_a_true_figure_no_page_prints_does_not_cost_the_answer(reason):
    company = COMPANY.model_copy(update={"evidence": [type("E", (), {"text": "Sales in the last year: Rs 6,102 crore, 45% of them abroad."})()]})
    m = ScriptedModel(scripts={"closer": closed(-1, reason, "s1", QUOTE)})
    got = close(company, [Question(id="latest_results", domain="growth", text="Were results in the last 90 days good?")], {"latest_results": blank("latest_results")}, pool(RESULTS), {}, m, "2026-12-23", [], [])
    assert got["latest_results"].reason.startswith(reason[:20]) and got["latest_results"].source_ids == ["s1"]


@pytest.mark.parametrize("reason", [
    "Profit fell from Rs 200 crore to Rs 160 crore, down 35%.",  # a wrong sum
    "A demand of Rs 6,171.53 lakh (about Rs 617 crore) is pending.",  # a wrong unit
    "Profit fell 20%.",  # nothing in the sentence to work it out from
    "Profit fell to Rs 160 crore and 45% of sales are at risk.",  # a small figure of ours may stand there by chance
])
def test_a_wrong_sum_or_unit_still_leaves_it_blank(reason):
    company = COMPANY.model_copy(update={"evidence": [type("E", (), {"text": "Sales in the last year: Rs 6,102 crore, 45% of them abroad."})()]})
    log = []
    m = ScriptedModel(scripts={"closer": closed(-1, reason, "s1", QUOTE)})
    assert close(company, [Question(id="vision", domain="growth", text="Is it good?")], {"vision": blank("vision")}, pool(RESULTS), {}, m, "2026-12-23", [], log) == {}
    assert log[0]["result"] == "closing: not proved" and log[0]["unproved"]


def test_the_log_says_when_no_quote_was_on_a_page():
    log = []
    m = ScriptedModel(scripts={"closer": closed(1, "It has a plan.", "s1", "Project PACE will double profit in three years")})
    close(COMPANY, [Question(id="vision", domain="growth", text="Is it good?")], {"vision": blank("vision")}, pool(PLAN), {}, m, "2026-12-23", [], log)
    assert log[0]["unproved"] == ["no quote is on a page it was shown"]
