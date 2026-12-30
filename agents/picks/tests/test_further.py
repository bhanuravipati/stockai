"""A true sentence with the wrong page beside it is looked for on the other pages before it is lost."""
from sentiment_agent.contract import Answer
from sentiment_agent.sources import SourceRegistry

from picks_agent import further

AUDIT = "The audit opinions are clean, and the company states no materially significant related-party transactions with potential conflict of interest."
PAGES = [
    "Independent auditor's report. In our opinion the accounts give a true and fair view. The audit opinions are clean.",
    "During the year there were no materially significant related party transactions that may have potential conflict of interests with the company.",
    "The central bank raised the repo rate by 50 basis points to 6.00% in December 2026.",
]


def pool(pages=PAGES, url="https://a.example/{}"):
    registry = SourceRegistry()
    for n, text in enumerate(pages, 1):
        registry.add_passage(registry.add(url.format(n), f"Page {n}"), text)
    return registry


def answer(q, reason, *ids, score=1):
    return Answer(question_id=q, score=score, reason=reason, source_ids=list(ids))


def look(before, after, judge=lambda claims: claims, registry=None):
    asked = []
    return *further.look([before], {before.question_id: after}, registry or pool(), lambda claims: asked.extend(claims) or judge(claims)), asked


def test_a_cut_sentence_returns_with_the_page_that_proves_it():
    changed, back, asked = look(answer("governance", AUDIT, "s1"), answer("governance", "The audit opinions are clean.", "s1"))
    assert changed["governance"].reason == "The audit opinions are clean. The company states no materially significant related-party transactions with potential conflict of interest."
    assert changed["governance"].source_ids == ["s1", "s2"] and changed["governance"].score == 1
    assert [a.source_ids for a in asked] == [["s2"]] and back[0]["sourceIds"] == ["s2"]


def test_it_stays_out_when_the_checker_refuses_it_again_or_rewords_it():
    before, after = answer("governance", AUDIT, "s1"), answer("governance", "The audit opinions are clean.", "s1")
    refuse = lambda claims: [c.model_copy(update={"score": None, "reason": ""}) for c in claims]  # noqa: E731
    reword = lambda claims: [c.model_copy(update={"reason": "Something else."}) for c in claims]  # noqa: E731
    assert look(before, after, refuse)[0] == look(before, after, reword)[0] == look(before, after, lambda claims: [])[0] == {}


def test_a_corrected_sentence_is_not_a_cut_one():
    before = answer("news_flow", "An investor sold 15.17 crore shares of the company in December 2026.", "s1")
    after = answer("news_flow", "An investor sold 1.52 crore shares of the company in December 2026.", "s1")
    assert look(before, after, registry=pool([*PAGES, before.reason]))[2] == []


def test_a_page_without_the_figure_is_not_tried():
    before = answer("india", "Demand is steady. The central bank raised the repo rate by 75 basis points in December 2026.", "s1")
    assert look(before, answer("india", "Demand is steady.", "s1"))[2] == []


def test_remarks_on_what_was_not_found_and_sentences_that_lean_on_another_are_left():
    before = answer("governance", "The audit opinions are clean. Related party transactions with potential conflict were not found. This may have potential conflict of interests with the company.", "s1")
    assert look(before, answer("governance", "The audit opinions are clean.", "s1"))[2] == []


def test_an_answer_refused_whole_needs_its_main_fact_and_loses_a_full_mark():
    rate = "The central bank raised the repo rate by 50 basis points to 6.00% in December 2026."
    none = Answer(question_id="india", score=None, reason="", source_ids=[])
    changed, _, _ = look(answer("india", rate, "s1", score=-2), none)
    assert (changed["india"].score, changed["india"].reason, changed["india"].source_ids) == (-1, rate, ["s3"])
    assert look(answer("india", f"Shoppers spend far less money at home now. {rate}", "s1"), none)[0] == {}


def test_forums_are_never_the_proof():
    before, after = answer("governance", AUDIT, "s1"), answer("governance", "The audit opinions are clean.", "s1")
    assert look(before, after, registry=pool(url="https://www.reddit.com/r/{}"))[2] == []


def test_nothing_cut_costs_nothing():
    a = answer("governance", AUDIT, "s1")
    assert look(a, a) == ({}, [], [])


def test_what_the_checker_kept_in_other_sentences_is_not_said_twice():
    whole = "The central bank raised the repo rate by 50 basis points to 6.00% in December 2026 while related party transactions stayed small"
    after = "The central bank raised the repo rate to 6.00%. It rose 50 basis points in December 2026. Related party transactions stayed small."
    assert further.cut(answer("india", whole, "s1"), answer("india", after, "s1")) == []


def test_a_vague_verdict_and_a_note_on_the_reading_are_not_looked_for():
    before = answer("india", "Demand is steady. The net India effect is small. Absolute rupee figures were not on the pages read.", "s1")
    assert further.cut(before, answer("india", "Demand is steady.", "s1")) == []


def test_an_absence_is_not_looked_for():
    for text in ("The company's own report does not discuss competition from large rivals", "No biscuit market share figure for the company was found", "The sources are third-party market reports, not the company's own figures"):
        assert further.cut(answer("competition", f"Prices held. {text}.", "s1"), answer("competition", "Prices held.", "s1")) == []
