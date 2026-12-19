import json
from datetime import datetime

import pytest

from equity_agent.ingestion.cache import FetchCache
from equity_agent.ingestion.ingest import ingest
from equity_agent.ingestion.local_docs import find_documents
from equity_agent.ingestion.manifest import Manifest
from equity_agent.ingestion.yahoo import CompanyNotFound, CompanyRef, MissingStatements, resolve_company
from equity_agent.schemas.findings import Citation
from fakes import FIXED_DAY, FakeServer, alpha_answers, ok, row, source
from make_docs import PORTRAIT, SLIDE, lines, make_pdf, make_xlsx

ALPHA = CompanyRef(symbol="ALPHA", name="Alpha Industries Limited", exchange="NSE", sector="Industrials", industry="Machinery", today=FIXED_DAY)
FILLER = "Ordinary words that make this page long enough to be read as text by the parser."


def letter(*body, symbol="ALPHA", company="Alpha Industries Limited"):
    top = [f"Symbol: {symbol}"] if symbol else []
    return (PORTRAIT, lines(50, 60, "National Stock Exchange of India Limited", *top, *body, f"For {company}", FILLER))


def presentation(ended="September 30, 2026", **who):
    slide = lambda title, *body: (SLIDE, lines(60, 40, "Investor Presentation Q4 & FY 2026", title, *body, size=20, gap=40))
    return make_pdf([letter("Re: Investor Presentation: Quarter and Half year", f"ended {ended}", **who), slide("Results", "(Rs. in Mn)", "Net profit 330"), slide("Order book", FILLER), slide("Plants", FILLER), slide("People", FILLER)])


def annual_report(year="2025-26", **who):
    page = lambda n, *body: (PORTRAIT, lines(50, 60, *body, FILLER) + [(300, 820, 9, str(n))])
    return make_pdf(
        [
            letter(f"Re: Annual Report for Financial Year {year}", **who),
            (PORTRAIT, lines(50, 60, "Contents", "Chairman's message 1", "Management discussion and analysis 2", "Standalone 3", "Consolidated 4")),
            page(1, "Dear shareholders"), page(2, "Outlook"), page(3, "Balance Sheet", "(Rs. in crore)"), page(4, "Balance Sheet"),
        ]
    )


def transcript(ended, **who):
    return make_pdf([letter("Sub: Transcript of the Earnings Conference Call for the quarter", f"ended {ended}", **who), (PORTRAIT, lines(50, 60, "Analyst: What about margins?", FILLER))])


def workbook(company="ALPHA INDUSTRIES LTD", profit=121.0):
    d1, d2 = datetime(2025, 3, 31), datetime(2026, 3, 31)
    return make_xlsx({"Profit & Loss": [["Narration", "Mar-25"], ["Sales", "=1+1"]], "Data Sheet": [["COMPANY NAME", company], ["PROFIT & LOSS"], ["Report Date", d1, d2], ["Sales", 1000, 1100], ["Net profit", 100, profit], ["BALANCE SHEET"], ["Report Date", d1, d2], ["Reserves", 400, 500]]})


@pytest.fixture
def folder(tmp_path):
    (tmp_path / "in").mkdir()
    return tmp_path / "in"


@pytest.fixture
def run(tmp_path, folder):
    def go(company=ALPHA, answers=None, server=None):
        server = server or FakeServer(alpha_answers() if answers is None else answers)
        return ingest(company, folder, tmp_path / "docs", server, FetchCache(tmp_path / "cache"))

    return go


def found(folder, symbol="ALPHA", name="Alpha Industries Limited"):
    return find_documents(folder, symbol, name)


# ---- matching files ----


def test_presentation_named_tran_is_a_presentation(folder):
    (folder / "alpha_tran.pdf").write_bytes(presentation())
    [doc], rejected = found(folder)
    assert (doc.kind, doc.period, rejected) == ("presentation", "Q2 FY27", [])


def test_period_comes_from_the_cover_not_the_page_header(folder):
    (folder / "deck.pdf").write_bytes(presentation())  # every slide's header still says Q4 & FY 2026
    assert found(folder)[0][0].period == "Q2 FY27"


@pytest.mark.parametrize(
    "ended, period",
    [("December 31, 2026", "Q3 FY27"), ("31st March, 2026", "Q4 FY26"), ("30 June 2026", "Q1 FY27")],
)
def test_quarters_follow_the_indian_financial_year(folder, ended, period):
    (folder / "deck.pdf").write_bytes(presentation(ended))
    assert found(folder)[0][0].period == period


def test_other_companys_file_is_ignored(folder):
    (folder / "a.pdf").write_bytes(presentation(symbol="OTHER", company="Other Mills Limited"))
    (folder / "b.xlsx").write_bytes(workbook("OTHER MILLS LTD"))
    assert found(folder) == ([], [])


def test_similar_group_company_is_not_matched(folder):
    (folder / "a.pdf").write_bytes(presentation(symbol=None, company="Alpha Industries Finance Limited"))
    (folder / "b.xlsx").write_bytes(workbook("ALPHA INDUSTRIES FINANCE LTD"))
    (folder / "c.pdf").write_bytes(presentation(symbol="ALPHA2", company="Alpha Industries Limited"))
    assert found(folder) == ([], [])


def test_names_with_an_ampersand_match(folder):
    (folder / "a.pdf").write_bytes(presentation(symbol=None, company="Gamma & Gamma Limited"))
    assert len(found(folder, "G&G", "Gamma & Gamma Limited")[0]) == 1


def test_symbol_folder_claims_its_files(folder):
    (folder / "alpha").mkdir()
    (folder / "alpha" / "notes.txt").write_text("Plant visit notes. The new line is running.", encoding="utf8")
    [doc], _ = found(folder)
    assert doc.kind == "other"


def test_unknown_kind_is_kept_as_other(folder):
    (folder / "x.pdf").write_bytes(make_pdf([letter("Re: Credit rating update")]))
    [doc], _ = found(folder)
    assert (doc.kind, doc.period) == ("other", "period unknown")


def test_unknown_period_is_never_latest(folder):
    (folder / "old.pdf").write_bytes(presentation("June 30, 2026"))
    (folder / "undated.pdf").write_bytes(make_pdf([letter("Re: Investor Presentation")]))
    docs, _ = found(folder)
    assert [(d.period, d.latest) for d in docs] == [("Q1 FY27", True), ("period unknown", False)]


def test_only_the_latest_of_each_kind_is_used_and_two_transcripts(folder):
    for name, ended in (("a", "March 31, 2026"), ("b", "June 30, 2026"), ("c", "September 30, 2026")):
        (folder / f"{name}.pdf").write_bytes(transcript(ended))
        (folder / f"{name}2.pdf").write_bytes(presentation(ended))
    docs, rejected = found(folder)
    assert [(d.kind, d.period) for d in docs] == [("presentation", "Q2 FY27"), ("transcript", "Q2 FY27"), ("transcript", "Q1 FY27")]
    assert len(rejected) == 3 and all("newer" in r.reason for r in rejected)


def test_unreadable_file_is_rejected_not_fatal(folder):
    (folder / "ALPHA").mkdir()
    (folder / "ALPHA" / "scan.pdf").write_bytes(make_pdf([(PORTRAIT, [])] * 2))
    (folder / "ALPHA" / "deck.pdf").write_bytes(presentation())
    docs, rejected = found(folder)
    assert len(docs) == 1
    assert rejected[0].what == "scan.pdf" and "scan" in rejected[0].reason


def test_missing_folder_is_no_documents(tmp_path):
    assert found(tmp_path / "nowhere") == ([], [])


# ---- the manifest ----


def test_manifest_lists_every_file_and_section(folder, run, tmp_path):
    (folder / "ar.pdf").write_bytes(annual_report())
    (folder / "deck.pdf").write_bytes(presentation())
    manifest = run()
    root = tmp_path / "docs"
    files = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()} - {"manifest.json"}
    listed = {s.file_path.removeprefix("/docs/") for d in manifest.docs for s in d.sections}
    assert files == listed
    assert Manifest.load(root) == manifest
    assert json.loads((root / "manifest.json").read_text(encoding="utf8"))["symbol"] == "ALPHA"


def test_statement_rows_are_citable(run, tmp_path):
    manifest = run()
    cite = Citation(file_path="/docs/statements/annual_income.json", section_id="netIncome", excerpt="121")
    assert manifest.has(cite)
    assert "121" in manifest.text(cite, tmp_path / "docs")
    assert manifest.row(cite, tmp_path / "docs").values["2026-03-31"] == 121
    assert not manifest.has(cite.model_copy(update={"section_id": "profit"}))
    assert not manifest.has(cite.model_copy(update={"file_path": "/docs/../secret"}))


def test_management_sections_have_their_own_folder(folder, run, tmp_path):
    (folder / "ar.pdf").write_bytes(annual_report())
    manifest = run()
    management = [s for d in manifest.docs if d.kind == "management" for s in d.sections]
    assert ["Dear shareholders" in manifest.text(Citation(file_path=s.file_path, section_id=s.section_id, excerpt=""), tmp_path / "docs") for s in management] == [True, False]
    assert all(s.file_path.startswith("/docs/management/") for s in management)


def test_section_files_state_unit_basis_and_page(folder, run, tmp_path):
    (folder / "ar.pdf").write_bytes(annual_report())
    section = next(s for d in run().docs if d.kind == "annual_report" for s in d.sections if s.basis == "standalone")
    text = (tmp_path / "docs" / section.file_path.removeprefix("/docs/")).read_text(encoding="utf8")
    assert "Unit: INR Cr" in text and "Accounts: standalone" in text and "Page: 5" in text


def test_missing_transcript_is_listed(folder, run):
    (folder / "deck.pdf").write_bytes(presentation())
    missing = run().missing
    assert any("transcript" in m for m in missing) and not any("presentation" in m for m in missing)


def test_no_documents_still_gives_a_manifest(run):
    manifest = run()
    assert {"statement", "ratios", "peers", "ownership", "macro", "news"} <= {d.kind for d in manifest.docs}
    assert len(manifest.missing) >= 3
    assert "ALPHA" in manifest.summary() and "transcript" in manifest.summary()


def test_summary_stays_short_for_a_long_document(folder, run):
    (folder / "ALPHA").mkdir()
    (folder / "ALPHA" / "long.txt").write_text("\n".join(f"# Heading {i}\nBody {i}" for i in range(900)), encoding="utf8")
    assert len(run().summary()) < 12_000


def test_workbook_alone_is_enough(folder, run):
    (folder / "w.xlsx").write_bytes(workbook())
    manifest = run(answers={})
    assert any(s.file_path == "/docs/history/w/annual_income.json" and s.section_id == "net_profit" for d in manifest.docs for s in d.sections)


def test_an_annual_report_alone_is_enough(folder, run):
    (folder / "ar.pdf").write_bytes(annual_report())
    assert any(d.kind == "annual_report" for d in run(answers={}).docs)


def test_missing_statements_stop_the_run(run):
    with pytest.raises(MissingStatements, match="income and balance.*ALPHA"):
        run(answers={"key_ratios": alpha_answers()["key_ratios"]})


def test_numeric_bse_code_gives_a_clear_error(run):
    numeric = ALPHA.model_copy(update={"symbol": "500999", "exchange": "BSE"})
    with pytest.raises(MissingStatements, match="trading symbol"):
        run(numeric, answers={})
    with pytest.raises(CompanyNotFound, match="trading symbol"):
        resolve_company("500999", "BSE", FakeServer({}), FIXED_DAY)


def test_company_is_resolved_from_yahoo():
    assert resolve_company("alpha", "NSE", FakeServer(alpha_answers()), FIXED_DAY) == ALPHA


def test_unconfirmed_currency_leaves_statements_out(folder, run):
    (folder / "w.xlsx").write_bytes(workbook())
    answers = alpha_answers()
    message = "The annual income statement's reporting currency could not be confirmed, so its figures are not shown."
    answers["financial_statements income annual"] = (message, [], False)
    manifest = run(answers=answers)
    assert not any(s.file_path == "/docs/statements/annual_income.json" for d in manifest.docs for s in d.sections)
    assert any("currency could not be confirmed" in r.reason for r in manifest.rejected)


def test_conflicting_figures_are_recorded(folder, run):
    (folder / "w.xlsx").write_bytes(workbook(profit=125.0))
    [conflict] = run().conflicts
    assert "2026-03-31" in conflict and "125" in conflict and "121" in conflict


def test_a_workbook_that_agrees_with_yahoo_is_marked_consolidated(folder, run):
    (folder / "w.xlsx").write_bytes(workbook())
    manifest = run()
    assert manifest.conflicts == []
    assert {s.basis for d in manifest.docs if d.kind == "history" for s in d.sections} == {"consolidated"}


def test_stale_quarterly_figures_are_listed(run):
    answers = alpha_answers()
    answers["financial_statements income quarterly"] = ok(source("q", [row("netIncome", {"2025-06-30": 30.0})]))
    assert any("2025-06-30" in m for m in run(answers=answers).missing)


# ---- fetching once ----


def test_same_key_is_fetched_once(run):
    server = FakeServer(alpha_answers())
    run(server=server)
    run(server=server)
    # the two quarterly statements this company does not have are asked for again; nothing else is
    again = {c for c in server.calls if server.calls.count(c) > 1}
    assert len(again) == 2 and all("quarterly" in args for _, args in again)


def test_a_failed_fetch_is_not_cached(tmp_path):
    cache, calls = FetchCache(tmp_path), []

    def fetch():
        calls.append(1)
        if len(calls) == 1:
            raise RuntimeError("down")
        return b"data"

    with pytest.raises(RuntimeError):
        cache.get_or_fetch("A&B", "2026-12-19", "x/y", fetch)
    assert cache.get_or_fetch("A&B", "2026-12-19", "x/y", fetch) == b"data"
    assert cache.get_or_fetch("A&B", "2026-12-19", "x/y", fetch) == b"data"
    assert len(calls) == 2


def test_a_failed_yahoo_call_is_listed_and_tried_again(run):
    answers = alpha_answers()
    answers["ownership"] = ("The ownership tool failed (timeout).", [], True)
    server = FakeServer(answers)
    assert any("ownership" in r.what for r in run(server=server).rejected)
    answers["ownership"] = alpha_answers()["ownership"]
    assert not any("ownership" in r.what for r in run(server=server).rejected)


def test_a_valuation_that_mixes_currencies_is_left_out(ingested):
    """Yahoo divides a rupee enterprise value by dollar EBITDA for companies that report in dollars."""
    got = ingested("INFY")
    import json as _json
    rows = {r["id"]: r["values"]["latest"] for p in (got.docs / "peers").glob("*.json") for r in _json.loads(p.read_text(encoding="utf8"))["rows"]}
    multiples = {k: v for k, v in rows.items() if k.endswith(".evToEbitda")}
    assert multiples["INFY.evToEbitda"] is None and any(multiples.values())
    assert any("EV/EBITDA" in r.what and "INFY" in r.what for r in got.manifest.rejected)
