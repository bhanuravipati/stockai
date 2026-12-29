"""Cash against profit is arithmetic, so code answers it."""
import pytest
from sentiment_agent.sources import SourceRegistry

from picks_agent.cash import cash_answer, says_little


def answer(*years, financial=False):
    registry = SourceRegistry()
    rows = [{"year": f"FY{23 + n}", "cash": c, "profit": p} for n, (c, p) in enumerate(years)]
    return cash_answer(rows, "Alpha", "ALPHA.NS", financial, registry), registry


@pytest.mark.parametrize("years,score", [
    (((2526, 2322), (2573, 2140), (2491, 2179), (2612, 2533)), 2),  # Britannia: above profit every year
    (((4959, 8474), (12135, 9576), (14072, 10929), (12419, 11479)), 1),  # Sun: above in total, short in one year
    (((2823, 2914), (3724, 4001), (3980, 4734), (4805, 5515)), 1),  # Eicher
    (((60, 100), (65, 100)), 0),
    (((1199, 2984), (4659, 3985), (564, 5321), (1541, 6062)), -1),  # BEL: well under half
    (((-50, 100), (-20, 100)), -2),
])
def test_the_mark_follows_the_share_of_profit_that_became_cash(years, score):
    assert answer(*years)[0].score == score


def test_the_reason_gives_total_and_latest_year_and_every_figure_is_on_its_page():
    from sentiment_agent.health import _numbers
    from picks_agent.guards import _figures
    got, registry = answer((1199, 2984), (4659, 3985), (564, 5321), (1541, 6062))
    assert "Rs 7,963 crore" in got.reason and "Rs 18,352 crore" in got.reason and "43%" in got.reason and "FY26" in got.reason
    assert _figures(got.reason) <= _numbers(registry.passage(got.source_ids[0]))


def test_a_lender_is_not_marked_down_for_lending():
    got, _ = answer((-5000, 1500), (-8000, 1700), financial=True)
    assert got.score == 0 and "loans" in got.reason


def test_too_little_to_go_by_is_no_answer():
    assert answer((10, 12))[0] is None and answer((None, 5), (3, None), (3, 4))[0] is None


def test_a_loss_over_the_years_is_no_profit_to_compare():
    assert answer((10, -50), (5, -20))[0] is None


def test_more_cash_than_profit_is_not_called_most_of_it():
    assert "Most of" not in answer((4959, 8474), (12135, 9576), (14072, 10929), (12419, 11479))[0].reason


@pytest.mark.parametrize("sector,industry,years,little", [
    ("Financial Services", "Capital Markets", ((249, 276), (386, 419), (543, 527), (467, 456)), False),  # a depository
    ("Financial Services", "Capital Markets", ((-21, 2083),), True),  # a broker: clients' money moves its cash
    ("Financial Services", "Capital Markets", ((900, 100), (100, 100)), True),
    ("Financial Services", "Banks - Regional", ((100, 100), (100, 100)), True),
    ("Financial Services", "Insurance - Life", ((100, 100), (100, 100)), True),
    ("Financial Services", None, ((100, 100), (100, 100)), True),
    ("Industrials", "Pumps", ((-50, 100), (-20, 100)), False),
])
def test_only_finance_whose_cash_moves_with_loans_or_clients_money_is_left_unmarked(sector, industry, years, little):
    assert says_little(sector, industry, [{"cash": c, "profit": p} for c, p in years]) is little
