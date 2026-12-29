"""The results a company files with the exchange as tagged data (XBRL): exact figures, with their quarter and whose accounts they are.
The layout follows published filings; no company's own file is copied here."""
import pytest
from sentiment_agent.contract import Answer
from sentiment_agent.sources import SourceRegistry
from test_documents import NAME, TODAY, lines  # noqa: F401

from picks_agent import basis
from picks_agent.documents import check_upload, find
from picks_agent.results_file import NotResults, page, read

QUARTER, HALF = ("2026-07-01", "2026-09-30"), ("2026-04-01", "2026-09-30")
AGO = ("2025-07-01", "2025-09-30")
FIGURES = {"RevenueFromOperations": 4170700000, "OtherIncome": 74000000, "Income": 4244700000, "ProfitBeforeTax": 650000000, "TaxExpense": 164000000, "ProfitLossForPeriod": 486000000}
LAST_YEAR = {"RevenueFromOperations": 3500000000, "OtherIncome": 50000000, "Income": 3550000000, "ProfitBeforeTax": 500000000, "TaxExpense": 100000000, "ProfitLossForPeriod": 400000000}


def filing(figures=None, dates=QUARTER, nature="Consolidated", company=NAME, symbol="ALPHA", extra="", prefix="in-capmkt", contexts="", head='<?xml version="1.0" encoding="UTF-8"?>'):
    figures = FIGURES if figures is None else figures
    facts = "".join(f'<{prefix}:{k} contextRef="OneD" unitRef="INR" decimals="-5">{v}</{prefix}:{k}>' for k, v in figures.items())
    return f"""{head}
<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:xbrldi="http://xbrl.org/2006/xbrldi" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:{prefix}="http://www.sebi.gov.in/xbrl/x/{prefix}">
<xbrli:context id="OneD"><xbrli:entity><xbrli:identifier scheme="x">1</xbrli:identifier></xbrli:entity><xbrli:period><xbrli:startDate>{dates[0]}</xbrli:startDate><xbrli:endDate>{dates[1]}</xbrli:endDate></xbrli:period></xbrli:context>{contexts}
<{prefix}:NameOfTheCompany contextRef="OneD">{company}</{prefix}:NameOfTheCompany><{prefix}:NSESymbol contextRef="OneD">{symbol}</{prefix}:NSESymbol>
<{prefix}:NatureOfReportStandaloneConsolidated contextRef="OneD">{nature}</{prefix}:NatureOfReportStandaloneConsolidated>
{facts}{extra}</xbrli:xbrl>""".encode()


def context(name, dates, inside=""):
    return f'<xbrli:context id="{name}"><xbrli:entity><xbrli:identifier scheme="x">1</xbrli:identifier>{inside}</xbrli:entity><xbrli:period><xbrli:startDate>{dates[0]}</xbrli:startDate><xbrli:endDate>{dates[1]}</xbrli:endDate></xbrli:period></xbrli:context>'


def test_the_figures_come_with_their_quarter_and_whose_they_are():
    got = read(filing())
    assert (got.company, got.symbol, got.basis, got.period) == (NAME, "ALPHA", "consolidated", "Q2 FY27")
    text = page(got, [])
    assert "Revenue from operations was ₹417.07 crore in Q2 FY27" in text and "Net profit was ₹48.60 crore in Q2 FY27" in text
    assert "whole group" in text and "year earlier" not in text, "without last year's file there is nothing to compare"


def test_last_years_file_gives_a_growth_worked_out_by_code():
    text = page(read(filing()), [read(filing(LAST_YEAR, AGO))])
    assert "Net profit was ₹48.60 crore in Q2 FY27, against ₹40.00 crore in Q2 FY26, a year earlier: up 21.5%" in text


@pytest.mark.parametrize("now,then,said", [
    (100_0000000, 200_0000000, "down 50.0%"), (100_0000000, -50_0000000, "a loss a year earlier"), (-30_0000000, 50_0000000, "a loss now, against a profit"),
])
def test_a_loss_never_gets_a_growth_figure(now, then, said):
    assert said in page(read(filing({"ProfitLossForPeriod": now})), [read(filing({"ProfitLossForPeriod": then}, AGO))])


@pytest.mark.parametrize("other", [filing(LAST_YEAR, AGO, nature="Standalone"), filing(LAST_YEAR, ("2025-04-01", "2025-06-30"))])
def test_another_basis_or_another_quarter_is_never_compared(other):
    assert "year earlier" not in page(read(filing()), [read(other)])


def test_a_bank_has_its_own_names_for_the_same_things():
    got = page(read(filing({"InterestEarned": 834266000000, "OtherIncome": 138310200000, "Income": 972576200000, "ProfitLossForThePeriod": 180000000000}, nature="Standalone")), [])
    assert "Interest earned was ₹83,426.60 crore" in got and "Net profit was ₹18,000.00 crore" in got and "parent company alone" in got


def test_the_year_so_far_is_kept_apart_from_the_quarter():
    extra = '<in-capmkt:ProfitLossForPeriod contextRef="FourD" unitRef="INR" decimals="-5">840000000</in-capmkt:ProfitLossForPeriod>'
    text = page(read(filing(extra=extra, contexts=context("FourD", HALF))), [])
    assert "Net profit was ₹48.60 crore in Q2 FY27" in text
    assert "For the first half of FY27 (1 Apr 2026 to 30 Sep 2026), not one quarter: net profit ₹84.00 crore" in text


def test_a_figure_of_one_segment_is_not_the_companys():
    inside = '<xbrli:segment><xbrldi:explicitMember dimension="x:Segments">x:Steel</xbrldi:explicitMember></xbrli:segment>'
    extra = '<in-capmkt:RevenueFromOperations contextRef="Seg" unitRef="INR" decimals="-5">990000000</in-capmkt:RevenueFromOperations>'
    assert "99.00" not in page(read(filing(extra=extra, contexts=context("Seg", QUARTER, inside))), [])


def test_two_different_figures_for_one_thing_are_both_left_out():
    extra = '<in-capmkt:ProfitLossForPeriod contextRef="OneD" unitRef="INR" decimals="-5">990000000</in-capmkt:ProfitLossForPeriod>'
    text = page(read(filing(extra=extra)), [])
    assert "Net profit" not in text and "Revenue from operations" in text


@pytest.mark.parametrize("body", [
    b"<html><body>Sign in</body></html>", b"not xml", filing({}), filing(nature="Something"),
    filing(head='<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]>'), filing().decode().replace("UTF-8", "UTF-16").encode("utf-16"),
])
def test_what_is_not_a_results_file_is_refused_in_plain_words(body):
    with pytest.raises(NotResults):
        read(body)


def test_the_growth_check_reads_the_page():
    """A wrong growth in an answer is caught against the filed figures."""
    registry = SourceRegistry()
    registry.add_passage(registry.add("file:x#page=1", f"{NAME}, results filed with the exchange, Q2 FY27"), page(read(filing()), [read(filing(LAST_YEAR, AGO))]))
    [table] = basis.tables(registry, NAME)
    assert (table.basis, table.quarter, table.rows["net profit"]) == ("consolidated", "Q2 FY27", ("48.60", "40.00"))
    wrong = Answer(question_id="latest_results", score=2, reason="Consolidated net profit rose 60% year on year in Q2 FY27.", source_ids=["s1"])
    assert "21.5%" in basis.fix(wrong, registry, NAME).reason


def put(tmp_path, **files):
    folder = tmp_path / "uploads" / "ALPHA" / "results_file"
    folder.mkdir(parents=True)
    for name, body in files.items():
        (folder / f"{name}.xml").write_bytes(body)
    registry = SourceRegistry()
    return registry, find("ALPHA", NAME, TODAY, tmp_path / "out", tmp_path / "cache", tmp_path / "none", registry, uploads=tmp_path / "uploads")


def test_two_added_files_are_saved_as_pages_that_can_be_cited(tmp_path):
    registry, got = put(tmp_path, now=filing(), then=filing(LAST_YEAR, AGO))
    used = [d for d in got["documents"] if d["kind"] == "results_file"]
    assert sorted(d["period"] for d in used) == ["Q2 FY26", "Q2 FY27"] and {d["status"] for d in used} == {"used"}
    newest = next(s for s in registry.all() if "Q2 FY27" in s.title)
    assert NAME in newest.title and "(consolidated accounts)" in newest.title and "up 21.5%" in registry.passage(newest.id)


def test_another_companys_file_is_refused(tmp_path):
    path = tmp_path / "x.xml"
    path.write_bytes(filing(company="Beta Chemicals Limited", symbol="BETA"))
    got = check_upload(path, "x.xml", "results_file", "ALPHA", NAME, TODAY)
    assert got["status"] == "wrong_company" and "Beta Chemicals" in got["reason"]


def test_an_added_file_is_checked_when_it_is_added(tmp_path):
    path = tmp_path / "x.xml"
    path.write_bytes(filing(nature="Standalone"))
    got = check_upload(path, "x.xml", "results_file", "ALPHA", NAME, TODAY)
    assert (got["status"], got["period"]) == ("used", "Q2 FY27") and "parent company alone" in got["reason"]
    path.write_bytes(filing(LAST_YEAR, AGO))
    assert "Note:" not in check_upload(path, "x.xml", "results_file", "ALPHA", NAME, TODAY)["reason"], "last year's quarter is wanted too"
    path.write_bytes(b"<a/>")
    assert check_upload(path, "x.xml", "results_file", "ALPHA", NAME, TODAY)["status"] == "unreadable"
    path.write_bytes(filing())
    assert check_upload(path, "x.xml", "annual_report", "ALPHA", NAME, TODAY)["status"] == "wrong_kind"
