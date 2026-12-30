"""A chart read from where its words stand proves the figures in it, each for its own quarter only."""
import pytest
from equity_agent.ingestion.parser import CHARTS, _sections
from sentiment_agent.sources import SourceRegistry

from picks_agent import knowledge as K

# As the file gives it: three values on one line, away from their quarters.
RAW = "Consolidated Financial Highlights\nTotal Income\n+44% YoY\n₹1,536 Cr ₹1,549 Cr ₹1,541 Cr\n₹1,261 Cr\n₹1,071 Cr\nQ2 FY26 Q3 FY26 Q4 FY26 Q1 FY27 Q2 FY27"
CHART = "Total Income | Q2 FY26: ₹1,071 Cr | Q3 FY26: ₹1,261 Cr | Q4 FY26: ₹1,536 Cr | Q1 FY27: ₹1,549 Cr | Q2 FY27: ₹1,541 Cr"


def kept(answer: str, page: str) -> bool:
    registry = SourceRegistry("s")
    title = "deck.pdf, Q2 FY27, page 3"
    i = registry.add("https://a.example/1.pdf", title)
    registry.add_passage(i, page)
    found = K.Found(found=True, answer=answer, quotes=[{"pageId": i, "text": "Consolidated Financial Highlights"}])
    return answer in K.check(registry, [K.Passage(i, title, page)], found, {})[0]


def page(charts=(CHART,)) -> str:
    return _sections("p3", "t", RAW, list(charts), page=3)[0].text


def test_the_chart_is_added_under_the_page_and_the_page_is_kept():
    assert page().endswith(f"{CHARTS}\n{CHART}") and "Consolidated Financial Highlights" in page()
    assert CHARTS not in page(())


@pytest.mark.parametrize("answer", ["Total income was ₹1,541 Cr in Q2 FY27.", "Total income was ₹1,541 Cr in Q2 FY27 against ₹1,071 Cr in Q2 FY26."])
def test_a_figure_is_proved_by_the_chart(answer):
    assert kept(answer, page()) and not kept(answer, page(()))


@pytest.mark.parametrize("answer", ["Total income was ₹1,549 Cr in Q2 FY27.", "Total income was ₹1,536 Cr in Q2 FY26.", "Profit after tax was ₹1,541 Cr in Q2 FY27."])
def test_but_not_for_another_quarter_or_name(answer):
    assert not kept(answer, page())


@pytest.mark.parametrize("answer, ok", [
    ("Total income was ₹1,541 Cr in Q2 FY27, up from ₹1,071 Cr a year earlier.", True),
    ("In Q2 FY27 total income was ₹1,541 Cr.", True),
    ("Total income for the quarter ended 30 September 2026 was ₹1,541 Cr.", True),
    ("Total income was ₹1,071 Cr in Q2 FY27 against ₹1,541 Cr in Q2 FY26.", False),
    ("In Q1 FY27 total income was ₹1,541 Cr.", False),
])
def test_the_period_may_stand_on_either_side(answer, ok):
    assert kept(answer, page()) == ok


def test_what_a_sentence_of_the_page_says_is_left_alone():
    said = "Total income in Q2 FY27 was ₹1,549 Cr after the restatement."
    lines, answer = [CHART], "Total income was ₹1,549 Cr in Q2 FY27."
    assert K._of_another_period(answer, lines, []) == {1549.0} and not K._of_another_period(answer, lines, [said])


@pytest.mark.parametrize("answer", ["Total income was ₹1,541 Cr (Q2 FY26: ₹1,071 Cr).", "Total income was ₹1,541 Cr against Q2 FY26 figures of ₹1,071 Cr."])
def test_a_period_that_opens_the_next_figure_is_not_this_ones(answer):
    assert kept(answer, page())


@pytest.mark.parametrize("answer", ["Total income was ₹1,541 Cr (Q2 FY27) against ₹1,071 Cr (Q2 FY26).", "Total income rose from ₹1,071 Cr in Q2 FY26 to ₹1,541 Cr in 2026."])
def test_a_period_in_brackets_or_a_bare_year_is_understood(answer):
    assert not K._of_another_period(answer, [CHART], [])
