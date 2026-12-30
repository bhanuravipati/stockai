from equity_agent.ingestion.charts import Word, charts

QUARTERS = ["Q2 FY26", "Q3 FY26", "Q4 FY26"]


def row(y, texts, x=100, step=60, size=10):
    """Words centred over the same columns."""
    return [Word(x + i * step - 0.25 * size * len(t), y, size, t) for i, t in enumerate(texts) if t]


def chart(values, dates=QUARTERS, name="Total Income", **at):
    return [*row(200, [None, name], **at), *(w for i, v in enumerate(values) for w in row(120 + 7 * i, [None] * i + [v], **at)), *row(100, dates, **at)]


def test_values_get_the_date_they_stand_above_whatever_order_the_file_has():
    assert charts(reversed(chart(["₹1,071 Cr", "₹1,261 Cr", "₹1,536 Cr"]))) == ["Total Income | Q2 FY26: ₹1,071 Cr | Q3 FY26: ₹1,261 Cr | Q4 FY26: ₹1,536 Cr"]


def test_charts_side_by_side_are_told_apart():
    found = charts(chart(["1", "2", "3"]) + chart(["7", "8", "9"], name="PAT", x=400))
    assert found == ["Total Income | Q2 FY26: 1 | Q3 FY26: 2 | Q4 FY26: 3", "PAT | Q2 FY26: 7 | Q3 FY26: 8 | Q4 FY26: 9"]


def test_a_name_on_two_lines_is_read_whole():
    words = chart(["83", "72", "77"], name="Days") + row(212, [None, "Net working capital"])
    assert charts(words)[0].startswith("Net working capital Days | ")


def test_a_half_year_may_follow_whole_years():
    assert charts(chart(["83", "72", "77", "113"], ["FY 2025", "FY 2026", "H1 FY 2027", "9M FY 2027"]))[0].endswith("FY26: 72 | H1 FY27: 77 | 9M FY27: 113")


def test_a_value_drawn_twice_for_its_shadow_is_one_value():
    assert len(charts(chart(["1", "2", "3"]) + row(134, [None, None, "3"]))) == 1


def test_a_growth_badge_is_neither_name_nor_value():
    assert charts(chart(["1", "2", "3"]) + row(180, [None, "+44% YoY"]))[0].startswith("Total Income | ")


def test_nothing_is_said_when_anything_is_in_doubt():
    whole = chart(["1", "2", "3"])
    assert charts(whole)
    assert not charts(whole + row(150, ["5", "6", "7"]))  # two series
    assert not charts(chart(["1", None, "3"]))  # a date without a value
    assert not charts([w for w in whole if w.text != "Total Income"])  # no name
    assert not charts(whole + row(85, ["Exports", None, "Domestic sales"]))  # a legend under it: whose values are these?
    assert not charts(whole + [Word(180, 200, 10, "PAT without dividend")])  # a legend above it
    assert not charts(chart(["1", "2%", "3"]))
    assert not charts(chart(["1", "2", "3"], name="INR Mn"))  # a unit is no name
    assert not charts([w for w in whole if w.text not in "123"] + [Word(125, 120, 10, "1"), *row(120, [None, "2", "3"])])  # between two dates


def test_a_tables_heading_is_no_chart():
    table = [Word(0, 90, 10, "Revenue"), *row(90, ["1", "2", "3"]), *row(100, QUARTERS), Word(0, 120, 10, "Profit"), *row(120, ["4", "5", "6"]), *row(130, QUARTERS)]
    assert not charts(table)


def test_the_title_of_the_page_is_not_part_of_the_name():
    assert charts(chart(["1", "2", "3"]) + [Word(150, 222, 24, "Key"), Word(200, 222, 24, "Highlights")])[0].startswith("Total Income | ")


def test_the_label_of_the_chart_above_is_not_this_charts_name():
    words = [w for w in chart(["4,892", "9,399", "9,914"]) if w.text != "Total Income"] + row(200, [None, "Capacity Utilization"])
    assert charts(words)
    assert not charts(words + row(180, QUARTERS, x=400))
