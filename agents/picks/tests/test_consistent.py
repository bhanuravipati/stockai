"""Figures put beside the wrong thing, and answers that contradict each other. Cases are from the paid run of 25 Dec 2026."""
import pytest
from sentiment_agent.contract import Answer
from sentiment_agent.sources import SourceRegistry

from picks_agent import consistent, guards
from picks_agent.agree import Clash, _holds

BARS = "Q2 FY27 Order Book by Entity Rs. Cr 800 610 600 5 Endoks Others 750 775 830 895 1,406 1,946 2,010 Q4 FY25 Q1 FY26 Q2 FY26 Q3 FY26 Q4 FY26 Q1 FY27 Q2 FY27 Consolidated Order Book Rs. Cr"
GREW = "The order book has grown from about Rs 1,406 Cr in Q2 FY26 to Rs 2,010 Cr in Q2 FY27, roughly 43%."
DECEMBER = "Net profit surged 90.3% in the December quarter. EBITDA more than doubled to ₹345.3 crore, lifting margins to 16.6% from 10.3% a year ago."
ESTIMATE = (
    "The bank's standalone net profit rose 20.1% to 148.43 billion rupees. The result was above the average analyst estimate of 143.65 billion rupees. "
    "Net interest income increased 17.7% to 253.39 billion rupees."
)
BEAT = "Standalone NII rose 17.7% to Rs 253.39 billion and beat the Bloomberg average estimate of Rs 143.65 billion (Rs 148.43 billion actual)."


def pages(*texts):
    registry = SourceRegistry()
    for n, text in enumerate(texts, 1):
        registry.add_passage(registry.add(f"https://a.example/{n}", f"Alpha page {n}"), text)
    return registry


def answer(reason, qid="order_book", score=1, ids=("s1",)):
    return Answer(question_id=qid, score=score, reason=reason, source_ids=list(ids))


def fixed(reason, *texts):
    return consistent.fix(answer(reason), pages(*texts)).reason


def test_a_bar_read_under_the_wrong_quarter_is_read_again():
    got = fixed(f"The book is large. {GREW}", BARS)
    assert got == "The book is large. The chart gives Rs 830 Cr for Q2 FY26, Rs 1,406 Cr for Q4 FY26 and Rs 2,010 Cr for Q2 FY27."
    assert "Q4 FY26" in consistent.problems(answer(GREW), pages(BARS))[0]


@pytest.mark.parametrize("reason,page", [
    ("It grew from Rs 830 Cr in Q2 FY26 to Rs 2,010 Cr in Q2 FY27.", BARS),  # right
    (GREW, BARS.replace("Q4 FY25 ", "")),  # one label short: nobody can say which bar is which
    (GREW, BARS.replace("830", "1,406")),  # the same height twice
    ("Profit was Rs 1,406 Cr in Q2 FY26.", "Profit 1,406 in Q2 FY26."),
    ("Revenue was Rs 1,406 Cr in Q2 FY26.", BARS),  # another measure than the chart's
])
def test_a_bar_is_left_alone(reason, page):
    assert fixed(reason, page) == reason


def test_a_figure_of_the_december_quarter_is_not_shown_as_september():
    assert fixed("Its Q3 CY26 EBITDA margin rose to 16.6% from 10.3% a year earlier.", DECEMBER) == "Its December quarter EBITDA margin rose to 16.6% from 10.3% a year earlier."


@pytest.mark.parametrize("reason,page", [
    ("Its Q3 FY26 EBITDA margin rose to 16.6%.", DECEMBER),  # Indian year: October to December
    ("Its Q3 CY26 margin was 12.9%.", "July-September Q3 CY2026: margin 12.9%."),
    ("Its Q3 CY26 margin was 16.6%.", DECEMBER + " In the September quarter it was 14%."),  # two quarters on the page
    ("Its Q3 CY26 margin was 16.6%, against 14% in Q2 CY26.", DECEMBER),  # two in the sentence
    ("Its Q3 CY26 margin was 15.1%.", DECEMBER),  # not this page's figure
])
def test_a_quarter_is_left_alone(reason, page):
    assert fixed(reason, page) == reason


def test_a_figure_that_another_page_gives_for_that_quarter_stands():
    reason = "Its Q3 CY26 margin was 16.6%."
    assert consistent.fix(answer(reason, ids=("s1", "s2")), pages(DECEMBER, "In the September quarter margin was 16.6%.")).reason == reason


def test_income_is_not_held_against_an_estimate_of_profit():
    got = fixed(BEAT, ESTIMATE)
    assert got == (
        'Standalone NII rose 17.7% to Rs 253.39 billion. On expectations a page says: "The bank\'s standalone net profit rose 20.1% to 148.43 billion rupees. '
        'The result was above the average analyst estimate of 143.65 billion rupees."'
    )
    assert "profit" in consistent.problems(answer(BEAT), pages(ESTIMATE))[0]


@pytest.mark.parametrize("reason,page", [
    ("Net profit rose 20.1% to Rs 148.43 billion and beat the estimate of Rs 143.65 billion.", ESTIMATE),
    (BEAT, "NII beat the estimate of 143.65 billion."),
    (BEAT, "The estimate was 143.65 billion."),  # the page does not say of what
    ("Net income of Rs 5 crore beat the estimate of Rs 4 crore.", "Profit of 5 crore beat the estimate of 4 crore."),
])
def test_an_estimate_is_left_alone(reason, page):
    assert fixed(reason, page) == reason


def test_a_fix_is_safe_to_repeat_and_leaves_a_blank_alone():
    registry = pages(BARS, DECEMBER, ESTIMATE)
    for reason in (GREW, "Its Q3 CY26 EBITDA margin rose to 16.6%.", BEAT):
        once = consistent.fix(answer(reason, ids=("s1", "s2", "s3")), registry)
        assert once.reason != reason and consistent.fix(once, registry) == once
    blank = Answer(question_id="order_book", score=None, reason="", source_ids=[])
    assert consistent.fix(blank, registry) == blank


def test_the_fixes_are_part_of_the_last_reading():
    assert "December quarter" in guards.finish([answer("Its Q3 CY26 margin was 16.6%.")], pages(DECEMBER), "Alpha", None)[0].reason


def part(qid, reason, score=1):
    return {"questionId": qid, "score": score, "reason": reason, "sourceIds": [qid]}


ORDERS = "Q2 FY27 fresh order intake was US$1,040 million, up from US$514 million."
JV = "The Sukrut JV targets 50% revenue growth in FY28."


@pytest.mark.parametrize("denial,other", [
    ("No specific new contract value was found for the period.", ORDERS),
    ("Management gives no numeric targets for the coming year and uses words such as 'optimistic'.", JV),
])
def test_what_one_answer_denies_is_quoted_from_the_answer_that_has_it(denial, other):
    got = consistent.denied([part("a", f"Something else. {denial}"), part("b", f"First. {other}")])
    assert got[0]["reason"] == f'Something else. {denial} But elsewhere in this report: "{other}"'
    assert got[0]["sourceIds"] == ["a", "b"] and got[0]["score"] == 1 and got[1]["reason"] == f"First. {other}"
    assert consistent.denied(got) == got


@pytest.mark.parametrize("denial,other", [
    ("No specific new contract value was found.", "Revenue was Rs 61,708 million."),
    ("Four projects may come up. No contract value was given.", ORDERS),  # about those projects
    ("It joined a partner network (no deal value stated).", ORDERS),
    ("No earlier targets were found to check against.", JV),  # the past, not the coming year
    ("Management gives no numeric targets for the coming year.", "The average analyst target of Rs 36,949 is 20% above the price."),
    ("Management gives no numeric targets for the coming year.", "The government targets 50% growth in sales of electric cars by FY28."),
    ("Management gives no margin target.", JV),  # denies less than that
    ("Management gives no targets for FY27.", JV),  # another year
])
def test_what_is_not_a_contradiction(denial, other):
    parts = [part("a", denial), part("b", other)]
    assert consistent.denied(parts) == parts


def test_blank_answers_take_no_part():
    parts = [part("a", "No contract value was found."), part("b", ORDERS, score=None)]
    assert consistent.denied(parts) == parts


def test_a_quarter_is_not_the_later_figure_of_a_whole_year():
    """Meesho: the results of one quarter were pasted into the answer on competition, which spoke of the year."""
    year = part("competition", "The FY26 consolidated net loss narrowed to Rs 1,357 crore from Rs 3,941 crore in FY25.", -1)
    line = "Q2 FY27 revenue rose 34% to Rs 4,131 crore and the consolidated net loss narrowed to Rs 132 crore."
    assert not _holds(Clash(about="competition", by="latest_results", quote=line, kind="later"), year, line, False)


EXPECTS = "Management expects growth to moderate to a CAGR of 7-8% over the next two years, down from the current 17-20% pace."


def test_one_answer_calls_a_target_the_only_one_and_another_has_a_second():
    """SPR Auto, 25 December 2026: guidance gave order wins as the only target; two other answers gave the growth expected."""
    only = 'Management\'s only verified forward target is mature-year order wins of "over 1,000 crores easily" (Q2 FY27 call), which is still pending.'
    got = consistent.denied([part("guidance", only), part("latest_results", f"Income rose 61%. {EXPECTS}")])
    assert got[0]["reason"] == f'{only} But elsewhere in this report: "{EXPECTS}"' and got[0]["score"] == 1
    assert consistent.denied(got) == got


@pytest.mark.parametrize("first,other", [
    ("Management's only plant is in Pune.", EXPECTS),
    ("The only target is margins of 20%.", "Analysts expect growth of 9% next year."),
    ("The only target is margins of 20%.", "The government expects growth of 7% this year."),
])
def test_what_is_not_a_second_target(first, other):
    parts = [part("guidance", first), part("demand", other)]
    assert consistent.denied(parts) == parts
