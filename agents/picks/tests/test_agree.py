"""The last reading of the whole report: one part must not deny or leave out what another part says."""
import pytest

from picks_agent import agree as module
from picks_agent.agree import Clash, agree
from picks_agent.budget import CreditSpent

BID = "BEL lost the Rs 15,000 crore fighter bid on 8 December 2026. Shares fell 4%."
APPROVED = "On 14 December 2026 the board approved Rs 13,779 crore for 30 mtpa of new capacity."
ANSWERS = [
    {"questionId": "vision", "score": 1, "reason": "Growth is planned beyond 240 mt, with no capital figure given for it.", "sourceIds": ["s1"]},
    {"questionId": "news_flow", "score": 1, "reason": APPROVED, "sourceIds": ["s2"]},
    {"questionId": "crowd_mood", "score": None, "reason": "", "sourceIds": []},
]
OBJECTIONS = [{"id": "objection_1", "severity": 2, "questionId": None, "text": BID, "sourceIds": ["s3"]}]


def run(monkeypatch, *clashes, answers=ANSWERS, error=None):
    shown = []

    def compare(listed, model, callbacks):
        shown.append(listed)
        if error:
            raise error
        return [Clash(about=a, by=b, quote=q, kind=k) for a, b, q, k in clashes]

    monkeypatch.setattr(module, "_compare", compare)
    got, gaps = agree(answers, OBJECTIONS, "Alpha Limited", None, [])
    return {a["questionId"]: a for a in got}, gaps, shown


def test_a_figure_one_answer_denies_is_quoted_from_the_answer_that_has_it(monkeypatch):
    got, gaps, shown = run(monkeypatch, ("vision", "news_flow", "approved Rs 13,779 crore for 30 mtpa", "denied"))
    assert got["vision"]["reason"].endswith(f'Elsewhere in this report: "{APPROVED}"')
    assert got["vision"]["sourceIds"] == ["s1", "s2"] and got["vision"]["score"] == 1 and gaps == []
    assert "objection_1" in shown[0] and "crowd_mood" not in shown[0]


def test_bad_news_an_answer_left_out_costs_it_a_point_but_never_adds_one(monkeypatch):
    clash = ("news_flow", "objection_1", "lost the Rs 15,000 crore fighter bid", "against")
    got, _, _ = run(monkeypatch, clash)
    assert got["news_flow"]["score"] == 0 and got["news_flow"]["reason"].endswith('"BEL lost the Rs 15,000 crore fighter bid on 8 December 2026."')
    low = [{**ANSWERS[1], "score": -2}]
    assert run(monkeypatch, clash, answers=low)[0]["news_flow"]["score"] == -2


@pytest.mark.parametrize("clash", [
    ("vision", "news_flow", "approved Rs 99,000 crore for new capacity", "denied"),  # words nobody wrote
    ("vision", "vision", "Growth is planned beyond 240 mt", "denied"),  # itself
    ("vision", "objection_9", "lost the Rs 15,000 crore fighter bid", "against"),  # no such part
    ("crowd_mood", "news_flow", "approved Rs 13,779 crore for 30 mtpa", "denied"),  # a blank stays blank
    ("vision", "news_flow", "the board approved", "denied"),  # too short to say anything
])
def test_what_code_cannot_prove_changes_nothing(monkeypatch, clash):
    assert list(run(monkeypatch, clash)[0].values()) == ANSWERS


def test_a_fact_already_told_is_not_told_twice_and_one_answer_gets_one_note(monkeypatch):
    told = [{**ANSWERS[0], "reason": "The board approved Rs 13,779 crore for 30 mtpa on 14 December 2026."}, ANSWERS[1]]
    clash = ("vision", "news_flow", "approved Rs 13,779 crore for 30 mtpa", "later")
    assert run(monkeypatch, clash, answers=told)[0]["vision"] == told[0]
    both = run(monkeypatch, clash, ("vision", "objection_1", "lost the Rs 15,000 crore fighter bid", "against"))[0]
    assert both["vision"]["reason"].count("Elsewhere") == 1


def test_a_failed_comparison_keeps_the_report_and_says_so_but_spent_credit_stops_it(monkeypatch):
    got, gaps, _ = run(monkeypatch, error=ValueError("no answer"))
    assert list(got.values()) == ANSWERS and "compared" in gaps[0]
    with pytest.raises(CreditSpent):
        run(monkeypatch, error=CreditSpent("spent"))


PLANT = "The board approved Rs 1,225 crore for a new plant adding 4.5 million units a year by 2029-30."
RESULTS = "Q2 FY27 net profit rose 19.8% to Rs 1,541 crore, reported on 30 October 2026."


def part(qid, score, reason):
    return {"questionId": qid, "score": score, "reason": reason, "sourceIds": [qid]}


@pytest.mark.parametrize("about,by,quote,kind", [
    # Eicher: expansion plans pasted into the answer on legal trouble
    (part("clean_record", -1, "A tax demand of Rs 1.64 crore is being appealed."), part("expansion", 2, PLANT), "a new plant adding 4.5 million units", "against"),
    # BEL: older results pasted into the news as if they were later
    (part("news_flow", 1, "On 10 December 2026 it announced orders of Rs 755 crore."), part("latest_results", 2, RESULTS), "Q2 FY27 net profit rose 19.8%", "later"),
    # Sun Pharma: the same settlement told twice, because the sentence also has another sum
    (part("clean_record", -1, "It settled a US case for Rs 922.7 crore in September 2026."), part("news_flow", -1, "It paid Rs 922.7 crore to settle a US case and Rs 346.2 crore on a deal."), "paid Rs 922.7 crore to settle", "against"),
    # good news is not bad news left out
    (part("news_flow", 1, "On 10 December 2026 it announced orders of Rs 755 crore."), part("latest_results", 2, RESULTS), "Q2 FY27 net profit rose 19.8%", "against"),
    # nothing is denied
    (part("vision", 1, "Growth is planned beyond 240 mt."), part("news_flow", 1, APPROVED), "approved Rs 13,779 crore for 30 mtpa", "denied"),
])
def test_a_clash_code_cannot_see_adds_nothing(monkeypatch, about, by, quote, kind):
    got, _, _ = run(monkeypatch, (about["questionId"], by["questionId"], quote, kind), answers=[about, by])
    assert got[about["questionId"]] == about


def test_a_later_size_of_the_same_thing_is_still_added(monkeypatch):
    old, new = part("advantage", 0, "The order book was Rs 73,882 crore as of 1 April 2026."), part("news_flow", 1, "Order book was Rs 68,717 crore as of 1 October 2026.")
    got, _, _ = run(monkeypatch, ("advantage", "news_flow", "Order book was Rs 68,717 crore", "later"), answers=[old, new])
    assert got["advantage"]["reason"].endswith('"Order book was Rs 68,717 crore as of 1 October 2026."')


def test_one_figure_ten_times_another_is_told_to_the_reader(monkeypatch):
    """Eicher: a slip of the tongue on the call gave 4.5 million in one part and the right 0.45 million in another."""
    right = part("latest_results", 2, "Capacity will grow by 0.45 million units from a greenfield plant by 2029-30.")
    _, gaps, _ = run(monkeypatch, answers=[part("expansion", 2, PLANT), right])
    assert len(gaps) == 1 and "4.5 million" in gaps[0] and "0.45 million" in gaps[0]


@pytest.mark.parametrize("a,b", [
    ("Sales were 4.5 million units.", "Exports were 0.45 million tonnes of steel."),  # another thing
    ("The plant adds 4.5 million units.", "The plant adds 4.5 million units."),
    ("Profit was Rs 100 crore.", "Capital spending was Rs 1,000 crore."),  # round sums differ by ten all the time
])
def test_figures_that_only_happen_to_be_ten_times_apart_are_left_alone(monkeypatch, a, b):
    assert run(monkeypatch, answers=[part("expansion", 1, a), part("news_flow", 1, b)])[1] == []
