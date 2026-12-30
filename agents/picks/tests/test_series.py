"""A slide that prints each bar's value above its quarter, with the chart's name in the middle; and what guidance left out."""
import pytest
from sentiment_agent.contract import Answer
from sentiment_agent.sources import SourceRegistry

from picks_agent import knowledge as K, overlooked

SLIDE = "\n".join([
    "Consolidated Financial Highlights", "Total Income", "+44% YoY", "₹1,536 Cr ₹1,549 Cr ₹1,541 Cr", "₹1,261 Cr", "₹1,071 Cr", "Q2 FY26 Q3 FY26 Q4 FY26 Q1 FY27 Q2 FY27",
    "₹604 Cr", "Q2 FY26", "₹721 Cr", "Q3 FY26", "EBITDA", "+60% YoY", "₹939 Cr", "Q4 FY26", "₹971 Cr", "Q1 FY27", "₹969 Cr", "Q2 FY27",
    "₹471 Cr", "Q2 FY26", "₹547 Cr", "Q3 FY26", "PAT", "+54% YoY", "₹686 Cr", "Q4 FY26", "₹735 Cr", "Q1 FY27", "₹725 Cr", "Q2 FY27", "01",
])


def kept(answer: str) -> bool:
    registry = SourceRegistry("s")
    i = registry.add("https://a.example/1.pdf", "deck.pdf, Q2 FY27, page 3")
    registry.add_passage(i, SLIDE)
    found = K.Found(found=True, answer=answer, quotes=[{"pageId": i, "text": "Consolidated Financial Highlights"}])
    return answer in K.check(registry, [K.Passage(i, "deck.pdf, Q2 FY27, page 3", SLIDE)], found, {})[0]


@pytest.mark.parametrize("answer", [
    "PAT was ₹725 Cr in Q2 FY27 against ₹471 Cr in Q2 FY26.",
    "Q2 FY27 consolidated PAT was ₹725 Cr, up from ₹471 Cr in Q2 FY26.",
    "EBITDA was ₹969 Cr in Q2 FY27.",
])
def test_a_bar_is_proved_by_its_quarter_and_its_charts_name(answer):
    assert kept(answer)


@pytest.mark.parametrize("answer", [
    "PAT was ₹735 Cr in Q2 FY27.",  # the quarter before's
    "PAT was ₹471 Cr in Q2 FY27 against ₹725 Cr in Q2 FY26.",  # turned round
    "PAT was ₹969 Cr in Q2 FY27.",  # the chart above's
    "EBITDA was ₹725 Cr in Q2 FY27.",
    "PAT was ₹725 Cr.",  # no quarter given
    "Total Income was ₹1,549 Cr in Q2 FY27.",  # three values on one line: which quarter each has is not printed
])
def test_a_bar_of_another_quarter_or_chart_is_not(answer):
    assert not kept(answer)


def pages(*texts: str) -> SourceRegistry:
    registry = SourceRegistry("s")
    for n, text in enumerate(texts, 1):
        registry.add_passage(registry.add(f"https://a.example/call.pdf#page={n}", f"call.pdf, Q2 FY27, page {n}"), text)
    return registry


SPEND = "On the second piece, on cost to grow, we've been talking about that roughly we\nspend between INR400 crores to INR500 crores a year. And in a good year we end up higher."
CAPEX = "As far as capex is concerned, we had given a guidance of about INR350 CR-INR450 CR for this fiscal year, FY 2027."


def guidance(reason: str, score: int | None = 0) -> Answer:
    return Answer(question_id="guidance", score=score, reason=reason, source_ids=["s1"])


@pytest.mark.parametrize("line, figure", [(SPEND, "INR400 crores"), (CAPEX, "INR350 CR")])
def test_a_yearly_spending_plan_left_out_is_pointed_at_and_then_quoted(line, figure):
    answer, registry = guidance("Management gives no numeric target for revenue."), pages(line)
    assert any(figure in n for n in overlooked.notes(answer, registry, "Alpha Limited", "2026-12-29"))
    after = overlooked.add(answer, registry, "Alpha Limited", "2026-12-29")
    assert figure in after.reason and after.score == 0
    assert overlooked.add(after, registry, "Alpha Limited", "2026-12-29") == after


@pytest.mark.parametrize("answer, line", [
    (guidance("It spends INR400 crores to INR500 crores a year on growth."), SPEND),  # already given
    (guidance("No target.", None).model_copy(update={"question_id": "vision"}), SPEND),
    (guidance("No target."), "Do you still spend between INR400 crores to INR500 crores a year?"),  # an analyst asks
    (guidance("No target."), "We spent between INR400 crores to INR500 crores last year."),
    (guidance("No target."), "Households spend about INR400 crores a year on this."),
])
def test_no_plan_is_seen_where_there_is_none(answer, line):
    assert not any("spend" in n for n in overlooked.notes(answer, pages(line), "Alpha Limited", "2026-12-29"))
