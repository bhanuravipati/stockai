import json

import pytest

from equity_agent.tools.calc_tools import CalcLedger, FinancialCalculator as Calc, calc_tools


def test_cagr():
    assert Calc.cagr(100, 121, 2) == {"value": 10.0, "unit": "%", "formula": "((121/100)^(1/2) - 1) * 100"}


def test_cagr_rejects_negative_end():
    with pytest.raises(ValueError, match="end_value"):
        Calc.cagr(100, -5, 3)


@pytest.mark.parametrize("start, periods", [(0, 3), (-1, 3), (100, 0)])
def test_cagr_rejects_a_bad_start_or_period(start, periods):
    with pytest.raises(ValueError, match="positive"):
        Calc.cagr(start, 121, periods)


def test_cagr_to_zero_is_minus_100():
    assert Calc.cagr(100, 0, 3)["value"] == -100


def test_ratio_zero_denominator():
    with pytest.raises(ValueError, match="zero"):
        Calc.ratio(1, 0)
    assert Calc.ratio(1, 4)["value"] == 25 and Calc.ratio(1, 4)["unit"] == "%"
    assert Calc.ratio(5, 4, as_percentage=False)["value"] == 1.25 and Calc.ratio(5, 4, False)["unit"] == "x"


def test_yoy_from_a_loss_to_a_profit():
    assert Calc.yoy_change(50, -50)["value"] == 200.0
    assert Calc.yoy_change(-60, -50)["value"] == -20.0
    with pytest.raises(ValueError, match="zero"):
        Calc.yoy_change(5, 0)


def test_average_difference_and_crore():
    assert Calc.average([1, 2, 6])["value"] == 3
    assert Calc.difference(3.87, 2.28)["value"] == 1.59
    assert Calc.to_crore(29766) == {"value": 2976.6, "unit": "INR Cr", "formula": "29766 / 10"}
    with pytest.raises(ValueError):
        Calc.average([])


def test_dcf_rejects_discount_below_terminal_growth():
    with pytest.raises(ValueError, match="terminal"):
        Calc.dcf_value(100, 10, 4, 4, 5)
    # one year: 110 / 1.12 + 110 * 1.04 / 0.08 / 1.12
    result = Calc.dcf_value(100, 10, 12, 4, 1)
    assert result["value"] == pytest.approx(1375.0, rel=1e-6)
    assert "assumption" in result["unit"]


def test_every_result_has_a_formula():
    results = [Calc.cagr(1, 2, 3), Calc.ratio(1, 2), Calc.yoy_change(2, 1), Calc.average([1]), Calc.difference(2, 1), Calc.to_crore(10), Calc.dcf_value(1, 1, 9, 1, 3)]
    assert all(r["formula"] and r["unit"] and "value" in r for r in results)


@pytest.fixture
def tools():
    ledger = CalcLedger()
    return ledger, {t.name: t for t in calc_tools(ledger)}


def test_tool_names(tools):
    assert set(tools[1]) == {f"compute_{n}" for n in ("cagr", "ratio", "yoy_change", "average", "difference", "to_crore", "dcf_value")}
    assert all(t.description for t in tools[1].values())


def test_tool_returns_error_text_instead_of_raising(tools):
    _, by_name = tools
    assert by_name["compute_ratio"].invoke({"numerator": 1, "denominator": 0}).startswith("Error: ")
    assert by_name["compute_yoy_change"].invoke({"current": float("inf"), "previous": 1}).startswith("Error: ")


def test_failed_call_is_not_in_the_ledger(tools):
    ledger, by_name = tools
    by_name["compute_ratio"].invoke({"numerator": 1, "denominator": 0})
    assert ledger.entries == []


def test_a_result_is_found_again_by_its_formula(tools):
    ledger, by_name = tools
    out = json.loads(by_name["compute_yoy_change"].invoke({"current": 121, "previous": 100}))
    entry = ledger.find(out["formula"].replace(" ", ""))  # models drop spaces
    assert (entry.op, entry.inputs, entry.result, entry.unit) == ("yoy_change", [121, 100], 21.0, "%")
    assert entry.recompute() == 21.0
    assert ledger.find("121/100") is None


def test_average_takes_a_list(tools):
    ledger, by_name = tools
    by_name["compute_average"].invoke({"values": [10, 20]})
    assert ledger.entries[0].inputs == [10, 20] and ledger.entries[0].recompute() == 15
