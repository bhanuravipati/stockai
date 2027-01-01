"""What a full answer holds and this one leaves out: found on the pages read and filled in their words."""
import pytest
from sentiment_agent.contract import Answer
from sentiment_agent.sources import SourceRegistry

from picks_agent import gaps, guards
from picks_agent.knowledge import CONSOLIDATED, STANDALONE

TODAY, NAME = "2026-12-30", "Alpha Finance Limited"
RATE = "The RBI raised the policy repo rate by 50 bps to 6.00% on 4 December 2026."
GOLD = "Dec 1, 2026 · Gold prices have fallen nearly 30% from their January 2026 peak, putting pledged jewellery at risk."
GUIDE = "AUM growth guidance: targeting ~25% AUM growth and ROE of 16-20% for the full year."


def web(*texts, title="A page"):
    registry = SourceRegistry()
    for n, text in enumerate(texts, 1):
        registry.add_passage(registry.add(f"https://a.example/{n}", title), text)
    return registry


def answer(q, reason, score=1):
    return Answer(question_id=q, score=score, reason=reason, source_ids=["s9"])


def fill(a, registry, *others, documents=()):
    once = gaps.fill([a, *others], registry, NAME, documents, TODAY)
    assert gaps.fill(once, registry, NAME, documents, TODAY) == once  # safe to repeat
    return once[0]


def test_an_answer_on_india_without_a_condition_gets_the_newest_rate():
    old = "The RBI raised the repo rate by 25 bps to 5.50% on 7 October 2026."
    got = fill(answer("india", "Volatility drives volumes."), web(old, RATE))
    assert RATE in got.reason and "5.50" not in got.reason and got.source_ids == ["s9", "s2"] and got.score == 1


@pytest.mark.parametrize("reason,page", [
    ("Inflation of 6.17% weighs on borrowers.", RATE),  # names a condition already
    ("Volatility drives volumes.", "She expects the RBI to have raised the repo rate further to 6.25% by December 2026."),
    ("Volatility drives volumes.", "The RBI cut the repo rate to 5.25% in February 2026."),  # old
])
def test_no_rate_is_added_when_one_is_said_or_none_is_current(reason, page):
    assert fill(answer("india", reason), web(page)).reason == reason


def test_a_price_called_high_that_has_fallen_is_corrected_and_loses_its_good_mark():
    got = fill(answer("world", "Elevated gold prices raise the value behind its loans."), web(GOLD))
    assert got.reason.endswith('But a newer page says: "Gold prices have fallen nearly 30% from their January 2026 peak, putting pledged jewellery at risk."') and got.score == 0


@pytest.mark.parametrize("reason,page", [
    ("Elevated gold prices raise the value behind its loans.", "Dec 1, 2026. In the 2020-21 period gold prices declined by around 15%."),
    ("Elevated gold prices raise the value behind its loans.", "Mar 1, 2026. Gold prices have fallen 5% this week."),
    ("Higher share prices help.", "Dec 1, 2026. Share prices have fallen 5% this week."),
    ("Elevated gold prices helped until gold prices fell 30% this year.", GOLD),
])
def test_an_old_fall_or_a_share_price_does_not_correct_it(reason, page):
    assert fill(answer("world", reason), web(page)).reason == reason


def test_a_target_for_the_full_year_is_found_though_the_year_stands_in_the_title():
    none = "Management gives no numerical growth, profit or return targets for FY27."
    registry = web(GUIDE, title="Alpha Finance Q2 FY27 results")
    assert GUIDE in fill(answer("guidance", none, 0), registry).reason
    sector = f"{none} It cites a sector forecast of 18-19%, which is not the company's own target."
    assert GUIDE in fill(answer("guidance", sector, 0), registry).reason
    assert gaps.notes(answer("guidance", none, 0), registry, NAME, TODAY)
    assert fill(answer("guidance", none, 0), web(GUIDE, title="Beta Bank Q2 FY27 results")).reason == none
    assert fill(answer("guidance", none, 0), web(GUIDE, title="Alpha Finance Q2 FY26 results")).reason == none


def test_an_answer_with_a_target_that_only_lacks_a_record_is_left_alone():
    given = "Management targets revenue of Rs 1,900 crore for FY27. No record of past targets being met was found."
    assert fill(answer("guidance", given), web(GUIDE, title="Alpha Finance Q2 FY27 results")).reason == given


def accounts(kind=CONSOLIDATED, unit="(All amounts in ₹ Millions)"):
    registry, documents = SourceRegistry(), {}
    for n, text in enumerate([f"{unit}\nProfit for the year | FY26: 20,830.00 | FY25: 18,243.73", f"{unit}\nNet cash used in operating activities | FY26: (206.03) | FY25: (9,621.60)"], 1):
        page = registry.add(f"https://a.example/ar.pdf#page={n}", f"Annual report, FY26, page {n} {kind}")
        registry.add_passage(page, text)
        documents[page] = "annual_report"
    return registry, documents


def test_cash_alone_gets_the_groups_profit_beside_it():
    alone = "Net cash used in operating activities was INR (206.03) million in FY26."
    registry, documents = accounts()
    got = fill(answer("cash_backed", alone, -1), registry, documents=documents)
    assert "INR 20,830.00 million in FY26 and INR 18,243.73 million in FY25" in got.reason and got.source_ids == ["s9", "s1"]
    for registry, documents in (accounts(STANDALONE), accounts(unit="")):  # not the group's, or no unit to give it in
        assert fill(answer("cash_backed", alone, -1), registry, documents=documents).reason == alone
    registry, documents = accounts()
    other = "Net cash from operating activities was INR 512.40 million in FY26."  # not a figure of the group's accounts
    assert fill(answer("cash_backed", other, -1), registry, documents=documents).reason == other


def test_news_without_the_quarter_just_reported_takes_it_from_the_answer_on_results():
    news = answer("news_flow", "Share options were granted in December.", 0)
    quarter = "Net profit rose 54% to Rs 725 crore in Q2 FY27."
    got = fill(news, web(), answer("latest_results", f"{quarter} Margins were steady."))
    assert got.reason == f"{news.reason} The latest results are news too: {quarter}" and got.score == 0
    assert fill(news, web(), answer("latest_results", "Net profit rose 54% in Q4 FY26.")).reason == news.reason


def test_the_last_step_of_every_report_fills_the_gaps():
    got = guards.finish([answer("india", "Volatility drives volumes.")], web(RATE), NAME, "Capital Markets", {}, TODAY)
    assert RATE in got[0].reason
