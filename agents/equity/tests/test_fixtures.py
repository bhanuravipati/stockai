import pytest

from conftest import COMPANIES
from equity_agent.schemas.findings import Citation


def rows(ingested, path):
    return {s.section_id: ingested.manifest.row(Citation(file_path=path, section_id=s.section_id, excerpt=""), ingested.docs)
            for d in ingested.manifest.docs for s in d.sections if s.file_path == path}


@pytest.mark.parametrize("symbol", COMPANIES)
def test_every_fixture_gives_a_usable_manifest(ingested, symbol):
    got = ingested(symbol)
    assert got.manifest.symbol == symbol
    kinds = {d.kind for d in got.manifest.docs}
    assert "statement" in kinds or "annual_report" in kinds
    for doc in got.manifest.docs:
        for s in doc.sections:
            assert got.manifest.text(Citation(file_path=s.file_path, section_id=s.section_id, excerpt=""), got.docs)


def test_a_lender_has_net_revenue_and_its_documents(ingested):
    got = ingested("MUTHOOTFIN")
    income = rows(got, "/docs/statements/annual_income.json")
    assert "revenue" not in income and income["operatingRevenue"].label.startswith("Net revenue")
    assert {"presentation", "annual_report", "management", "history"} <= {d.kind for d in got.manifest.docs}
    slides = next(d for d in got.manifest.docs if d.kind == "presentation")
    assert slides.period == "Q2 FY27"
    assert [s.entity for s in slides.sections if s.entity] == ["Muthoot Money Limited"]
    assert "standalone" in {s.basis for s in slides.sections}
    assert got.manifest.conflicts == []


def test_a_dollar_reporter_says_it_was_converted(ingested):
    statement = next(d for d in ingested("INFY").manifest.docs if d.kind == "statement")
    assert "converted from USD" in statement.note


def test_a_loss_maker_keeps_its_negative_profit(ingested):
    assert rows(ingested("SWIGGY"), "/docs/statements/annual_income.json")["netIncome"].values["2026-03-31"] < 0


def test_a_trust_without_yahoo_statements_runs_on_its_report(ingested):
    got = ingested("EMBASSY")
    assert not any(d.kind == "statement" for d in got.manifest.docs)
    report = next(d for d in got.manifest.docs if d.kind == "annual_report")
    assert ("INR Mn", "consolidated") in {(s.unit, s.basis) for s in report.sections}
