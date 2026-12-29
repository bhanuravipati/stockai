"""A true figure given for the parent alone, for a whole year, or without the year before. The shapes are from the paid runs on two defence companies."""
import pytest
from sentiment_agent.contract import Answer
from sentiment_agent.sources import SourceRegistry

from picks_agent import guards
from picks_agent.basis import fix, problems, quarter_as_year, tables, year_before
from picks_agent.knowledge import _worth_asking

NAME = "Alpha Systems Limited"


def table(basis, *rows, head=("Q2 FY27", "Q2 FY26", "YoY", "Q1 FY27", "QoQ"), unit="₹ crore"):
    return "\n".join([basis, unit, "Particulars", *head, *(c for row in rows for c in row)]) + "\n"


GROUP = table("Consolidated", ("Total income", "424.47", "21.66", "n/a", "379.23", "+11.9%"), ("Revenue from operations", "417.07", "18.15", "n/a", "374.28", "+11.4%"), ("Net profit", "48.60", "4.22", "n/a", "35.41", "+37.2%"))
PARENT = table("Standalone", ("Total income", "57.10", "21.90", "+160.7%", "47.55", "+20.1%"), ("Revenue from operations", "46.52", "18.15", "+156.3%", "41.33", "+12.6%"), ("Net profit", "14.88", "3.56", "+317.5%", "9.57", "+55.5%"))
TITLE = "Alpha Systems Q2 FY27 Results"
QUARTERLY = "Q2 FY27 consolidated revenue rose about 11% quarter-on-quarter to INR 417 crore."


def pages(*texts, title=TITLE, own=False):
    registry = SourceRegistry()
    for n, text in enumerate(texts, 1):
        registry.add_passage(registry.add(f"https://a.example/ar.pdf#page={n}" if own else f"https://a.example/{n}", title), text)
    return registry


def answer(reason, *ids, qid="latest_results", score=1):
    return Answer(question_id=qid, score=score, reason=reason, source_ids=list(ids) or ["s1"])


def test_a_page_of_quarters_is_read_by_basis_and_by_year():
    group, parent = tables(pages(GROUP + PARENT), NAME)
    assert (group.basis, group.quarter, group.unit, group.rows["revenue"]) == ("consolidated", "Q2 FY27", "crore", ("417.07", "18.15"))
    assert parent.basis == "standalone" and parent.rows["net profit"] == ("14.88", "3.56")


@pytest.mark.parametrize("text", [
    GROUP.replace("Consolidated\n", ""),  # whose figures they are is not said
    GROUP.replace("₹ crore\n", ""),  # nor in what unit
    GROUP.replace("Q2 FY26", "Q4 FY26"),  # no year-earlier quarter
    "Consolidated\n₹ crore\nChange\nRevenue\n4,132\n",
])
def test_a_table_that_leaves_a_doubt_is_not_read(text):
    assert tables(pages(text), NAME) == []


def test_another_companys_table_is_not_read():
    assert tables(pages(GROUP, title="Beta Metals Q2 FY27 Results"), NAME) == []


def test_the_parents_growth_that_no_page_bears_out_gives_way_to_the_whole_groups():
    registry, a = pages(GROUP + PARENT), answer(f"{QUARTERLY} Standalone figures show revenue up 1382.2% year-on-year.")
    assert "parent company alone" in problems(a, registry, NAME)[0] and "1382.2%" in problems(a, registry, NAME)[0]
    fixed = fix(a, registry, NAME)
    assert "1382.2" not in fixed.reason and "₹417.07 crore against ₹18.15 crore a year earlier" in fixed.reason and QUARTERLY in fixed.reason
    assert fixed.score == a.score and fix(fixed, registry, NAME) == fixed


def test_a_true_growth_of_the_parent_stays_and_the_groups_is_added():
    fixed = fix(answer(f"{QUARTERLY} Standalone revenue rose 156.3% year-on-year."), pages(GROUP + PARENT), NAME)
    assert "156.3%" in fixed.reason and "For the whole group" in fixed.reason


def test_a_profit_the_answer_gives_otherwise_is_not_set_beside_another():
    fixed = fix(answer("Q2 FY27 consolidated PAT rose to INR 52 crore. Standalone revenue rose 156.3% year-on-year."), pages(GROUP + PARENT), NAME)
    assert "417.07" in fixed.reason and "48.60" not in fixed.reason


@pytest.mark.parametrize("reason", [
    "Q2 FY27 consolidated profit rose 22.3% y/y to Rs 48.60 crore; standalone rose 317.5%.",
    "Q2 FY27 consolidated revenue was 417.07 crore against 18.15 crore a year earlier. Standalone revenue rose 156.3% year-on-year.",
    "Q2 FY27 revenue rose 11% quarter-on-quarter.",
    "Q1 FY27 standalone revenue rose 90% year-on-year.",  # a quarter the page is not about
])
def test_an_answer_that_has_the_group_or_no_yearly_growth_is_left_alone(reason):
    assert fix(answer(reason), pages(GROUP + PARENT), NAME).reason == reason


def test_a_growth_of_the_group_that_another_page_contradicts_is_said_to_be_in_doubt():
    page = table("Consolidated", ("Revenue", "394", "319", "+23.7%"), head=("Q2 FY27", "Q2 FY26", "Change"))
    fixed = fix(answer("Q2 FY27 consolidated revenue rose 80% year-on-year."), pages(page), NAME)
    assert "23.5%, not 80%, so it is in doubt" in fixed.reason and fix(fixed, pages(page), NAME) == fixed
    assert problems(answer("Q2 FY27 consolidated revenue rose 24% year-on-year."), pages(page), NAME) == []


LIST = "Revenue grew 16% QoQ, from Rs. 323 Crore to Rs. 374 Crore.\nOperational EBITDA margin moderated from 17% to\n16%, consistent with FY 26 trends."


def test_a_change_on_the_quarter_before_is_not_the_years():
    a = answer("Operational EBITDA margin moderated from 17% to 16% in FY26 as the new business scaled.", qid="competition", score=0)
    assert "quarter before" in problems(a, pages(LIST), NAME)[0]
    assert fix(a, pages(LIST), NAME).reason == "Operational EBITDA margin moderated from 17% to 16% from one quarter to the next as the new business scaled."


@pytest.mark.parametrize("page", ["The margin moderated from 17% to 16% in FY26.", LIST + " Revenue rose 40% YoY.", "Revenue grew 16% QoQ." + " The plant ran well." * 30 + " The margin moderated from 17% to 16%."])
def test_a_page_that_may_mean_the_year_changes_nothing(page):
    assert quarter_as_year(answer("The margin moderated from 17% to 16% in FY26.", qid="competition"), pages(page)) == []


CHARTS = "Order Book Status\n(In Crore)\nFY23FY22\n687.69\n973.64\n439.85\nFY24 FY25 FY26\nFY23FY22\n1,336.04\n691.94\n1,401.97\nFY24 FY25 FY26\n"
WORDS = "Our order book as at 31 March 2026 stood at ₹1,336.04 crore. Revenue was ₹687.69 crore in FY26, compared with ₹973.64 crore in FY25."


def book(reason="The order book was Rs 1,375.7 crore at 30 Sep 2026."):
    return answer(reason, qid="order_book")


def test_the_order_book_a_year_earlier_comes_from_the_companys_own_chart():
    registry = pages(CHARTS, WORDS, own=True)
    fixed = fix(book(), registry, NAME)
    assert fixed.reason.endswith("At the end of FY26 the order book was ₹1,336.04 crore, against ₹691.94 crore a year earlier.") and fixed.source_ids == ["s1"]
    assert fix(fixed, registry, NAME) == fixed


@pytest.mark.parametrize("charts, words", [
    (CHARTS, "Our order book stood at ₹1,336.04 crore."),  # nothing shows which way the bars run
    (CHARTS, WORDS.replace("973.64", "439.85")),  # the second bar is not the year before
    (CHARTS, WORDS.replace("1,336.04", "1,401.97")),  # the newest is not first
    ("Order Book Status 1,336.04 crore", WORDS),
])
def test_a_chart_whose_years_are_not_proved_is_not_read(charts, words):
    assert year_before(book(), pages(charts, words, own=True)) is None


def test_an_answer_with_a_yearly_change_needs_no_chart():
    assert year_before(book("The order book rose 20% year on year."), pages(CHARTS, WORDS, own=True)) is None


@pytest.mark.parametrize("missing, question, worth", [
    ("Same quarter a year earlier revenue", "What were revenue and net profit against a year earlier?", True),
    ("Foreign currency trade payables amount", "What share of cost is imported?", False),
    ("The reason for the fall in demand", "What was revenue in FY26?", False),
    ("Exact revenue by customer", "What was revenue in FY26?", False),
    ("Revenue in FY26", "Who are the main rivals?", False),
])
def test_only_a_main_fact_that_was_asked_for_is_worth_a_second_search(missing, question, worth):
    assert _worth_asking(missing, question) is worth


def test_a_run_asks_the_analyst_first_and_has_the_last_word():
    registry, a = pages(GROUP + PARENT), answer(f"{QUARTERLY} Standalone figures show revenue up 1382.2% year-on-year.")
    assert any("parent company alone" in p for p in guards.problems(a, registry, NAME))
    assert "₹18.15 crore a year earlier" in guards.finish([a], registry, NAME, None)[0].reason
