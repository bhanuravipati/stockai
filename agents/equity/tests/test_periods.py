import pytest

from equity_agent.ingestion.periods import UNCLEAR, UNNAMED, find_periods, label_columns, mixed_charts, parse_period, same_period


@pytest.mark.parametrize("text, name", [
    ("Q2 FY 2027", "Q2 FY27"), ("Q2FY27", "Q2 FY27"), ("H1 FY27", "H1 FY27"), ("9M FY26", "9M FY26"),
    ("FY26", "FY26"), ("FY 2025-26", "FY26"), ("FY 2025-2026", "FY26"), ("2025-26", "FY26"), ("F.Y. 2026", "FY26"),
    ("Sep-26", "Sep-26"), ("Sept-25", "Sep-25"), ("March 31, 2026", "Mar-26"), ("31st March 2026", "Mar-26"),
    ("31.03.2026", "Mar-26"), ("2026-09-30", "Sep-26"), ("Year ended March 31, 2026", "FY26"),
    ("quarter ended September 30, 2026", "Q2 FY27"), ("half year ended September 30, 2026", "H1 FY27"),
    ("year ended December 31, 2025", "year to Dec-25"), ("year to Dec-25", "year to Dec-25"),
])
def test_periods_are_read_in_every_common_form(text, name):
    assert str(parse_period(text)) == name


@pytest.mark.parametrize("text", ["latest", "1,234", "Tier 1", "page 26", "May be", "General Circular No. 02/2022"])
def test_other_text_is_not_a_period(text):
    assert parse_period(text) is None


def test_same_period():
    def same(a, b, **k):
        return same_period(parse_period(a, **k), parse_period(b, **k))
    assert same("FY26", "Mar-26") and same("Q2 FY27", "2026-09-30") and same("H1 FY27", "Sep-26")
    assert not same("Q4 FY26", "FY26") and not same("Q2 FY27", "Q2 FY26") and not same("Q2 FY27", "H1 FY27")
    assert same("FY25", "2025-12-31", year_end=12) and not same("FY25", "2025-03-31", year_end=12)


def test_periods_are_found_in_prose():
    assert [str(p) for *_, p in find_periods("NIM 12.66% in Q2 FY26 against 11.93% in Q2 FY27")] == ["Q2 FY26", "Q2 FY27"]


def test_each_figure_gets_its_column():
    text = "Average Loan Assets Mar-26 H1 FY 2027 Q2 FY 2027 Q2 FY 2026\nNet Interest Margin 12.75 11.16 11.93 12.66"
    assert label_columns(text).split("\n")[1] == "Net Interest Margin | Mar-26: 12.75 | H1 FY27: 11.16 | Q2 FY27: 11.93 | Q2 FY26: 12.66"


def test_growth_note_and_blank_columns():
    text = "Particulars Note As at March 31, 2026 As at March 31, 2025 YoY (%)\nLoans 8 1,100 1,000 10\nOther 9.1 50 - -\nTotal 1,150 1,000 15"
    assert label_columns(text).split("\n")[1:] == [
        "Loans | Mar-26: 1,100 | Mar-25: 1,000 | YoY (%): 10",
        "Other | Mar-26: 50 | Mar-25: - | YoY (%): -",
        "Total | Mar-26: 1,150 | Mar-25: 1,000 | YoY (%): 15",
    ]


def test_a_heading_over_several_lines():
    text = "Particulars\nYear ended\nMarch 31, 2026\nYear ended\nMarch 31, 2025\nRevenue | 45,312.40 | (40,018.73)"
    assert label_columns(text).endswith("Revenue | FY26: 45,312.40 | FY25: (40,018.73)")


def test_rows_that_do_not_fit_are_left_alone():
    text = "Mar-26 Mar-25\nTier 1 capital 5 19.8 20.1\nBranches opened this year 12"
    assert label_columns(text) == text


@pytest.mark.parametrize("heading", ["Liabilities Jun-26 Jun-26 Mar-26 Sep-25", "Assets Jun-26n-26 Mar-26 Sep-25"])
def test_garbled_headings_are_flagged_not_guessed(heading):
    got = label_columns(f"Mar-26 Mar-25\nA 1 2\n{heading}\nLoans 10 20 30 40\nCash 1 2").split("\n")
    assert got[1] == "A | Mar-26: 1 | Mar-25: 2"
    assert got[2:] == [heading, UNCLEAR, "Loans 10 20 30 40", "Cash 1 2"]


def test_headings_the_growth_column_contradicts_are_flagged():
    rows = "\nLoans 100 150 50\nCash 200 260 30\nDebt 100 120 20"
    assert UNCLEAR in label_columns("Sep-26 Sep-25 YoY (%)" + rows)
    assert UNCLEAR not in label_columns("Sep-25 Sep-26 YoY (%)" + rows)


def test_prose_is_not_a_heading():
    for text in ("in Q2 FY27 compared with Q2 FY26\nBranches 10 20", "for March 31, 2026 and March 31, 2025\nBranches 10 20"):
        assert label_columns(text) == text


def test_chart_values_do_not_take_a_tables_headings():
    """A chart's dates are printed under its values, and may run the other way from the table above."""
    text = "Sep-26 Jun-26 Mar-26\nGold loans 30 20 10\nLender's view\n2,208\n43% 41% 35%\nMar-26 Jun-26 Sep-26\nMargin of safety\n3,001\n53% 51% 46%\nMar-26 Jun-26 Sep-26\nEquity"
    got = label_columns(text).split("\n")
    assert got[1] == "Gold loans | Sep-26: 30 | Jun-26: 20 | Mar-26: 10"
    assert got[4] == f"{UNNAMED} 43% 41% 35%"
    assert got[8] == f"{UNNAMED} | Mar-26: 53% | Jun-26: 51% | Sep-26: 46%"


def test_values_under_their_name_are_a_normal_row():
    text = "Mar-26 Mar-25\nNet gain on derecognition of assets\n100 90"
    assert label_columns(text).split("\n")[2] == "Mar-26: 100 | Mar-25: 90"


def test_a_chart_of_several_series_is_marked_as_unnamed():
    text = "20.7% 19.4%\n38.5% 42.1%\nQ2FY26 Q3FY26\nMSME Gold\n56,019 58,862\n1,04,065 1,27,992\nQ2FY26 Q3FY26\nMSME Gold\n160,084\n186,854"
    got = label_columns(text).split("\n")
    assert [line.startswith(UNNAMED) for line in got] == [True, True, False, False, True, True, False, False, False, False]
    assert "56,019" in got[4] and mixed_charts(text) == mixed_charts("\n".join(got)) == {0, 1, 4, 5}


@pytest.mark.parametrize("text", [
    "Margin\n43% 41%\nQ2FY26 Q3FY26\nStrong quarter",  # one series, one value for each date
    "Particulars\nQ2FY26 Q3FY26\nRevenue from operations\n100 200\nProfit\n10 20",  # a table with wrapped names
])
def test_one_series_and_tables_are_not_mixed_charts(text):
    assert mixed_charts(text) == set()


@pytest.mark.parametrize("note", ["All amounts in crore", "(₹ in Mn)", "All figures are in INR lakhs"])
def test_a_note_on_units_is_not_the_name_of_a_charts_values(note):
    text = label_columns(f"Q2FY26 Q3FY26 Q2FY27\nNet Profit\n{note}\n115 113 129")
    assert text.split("\n")[-1].startswith(UNNAMED)


def test_a_real_name_above_the_values_is_kept():
    assert "[Chart" not in label_columns("Q2FY26 Q3FY26 Q2FY27\nNet Profit\n115 113 129")
