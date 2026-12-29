import json
from datetime import date

import pytest
from make_docs import PORTRAIT, lines, make_pdf
from sentiment_agent.sources import SourceRegistry

from picks_agent import documents
from picks_agent.documents import NO_ACCOUNTS, check_upload, find, latest_quarter

TODAY = date(2026, 12, 22)
NAME = "Alpha Industries Limited"
REAL_MINIMUM = documents.MIN_REPORT_PAGES
CALL = ["Operator:", "Ladies and gentlemen, good day. Welcome to the conference call for the quarter.", "We begin with an earnings presentation from management."]


@pytest.fixture(autouse=True)
def short_reports_are_fine_here(monkeypatch):
    monkeypatch.setattr(documents, "MIN_REPORT_PAGES", 1)


def pdf(*texts, pages=1):
    return make_pdf([(PORTRAIT, lines(50, 60, *texts)) for _ in range(pages)])


def report(company=NAME, year="2025-26"):
    return pdf(company, f"Annual Report {year}", "Our business made and sold widgets across India this year.", "Cash flows from operating activities 12", pages=2)


def transcript(quarter_end="September 30, 2026", company=NAME):
    return pdf(company, "Transcript of the Earnings Conference Call", f"For the quarter ended {quarter_end}", "Good evening and welcome to the call.")


def book(first, inside, pages=8):
    """A report whose opening page and later pages say different things."""
    return make_pdf([(PORTRAIT, lines(50, 60, *first)), *[(PORTRAIT, lines(50, 60, *inside)) for _ in range(pages)]])


def add(tmp_path, kind, body, name="mine.pdf"):
    folder = tmp_path / "uploads" / "ALPHA" / kind
    folder.mkdir(parents=True, exist_ok=True)
    (folder / name).write_bytes(body)


def read(tmp_path, registry=None, user_docs=None):
    return find(
        "ALPHA", NAME, TODAY, tmp_path / "out", tmp_path / "cache", user_docs or tmp_path / "none",
        registry or SourceRegistry(), uploads=tmp_path / "uploads",
    )


def check(tmp_path, kind, body):
    path = tmp_path / "x.pdf"
    path.write_bytes(body)
    return check_upload(path, "x.pdf", kind, "ALPHA", NAME, TODAY)


def of(result, status=None, kind=None):
    return [d for d in result["documents"] if (status is None or d["status"] == status) and (kind is None or d["kind"] == kind)]


@pytest.mark.parametrize("today,expected", [
    (date(2026, 12, 22), (27, 2)), (date(2026, 11, 1), (27, 1)), (date(2026, 5, 20), (26, 4)), (date(2026, 2, 1), (26, 2)),
])
def test_the_latest_reported_quarter_follows_the_indian_year_and_allows_time_to_publish(today, expected):
    assert latest_quarter(today) == expected


def test_an_added_annual_report_is_split_into_registered_pages(tmp_path):
    add(tmp_path, "annual_report", report())
    registry = SourceRegistry()
    result = read(tmp_path, registry)
    [used] = of(result, "used", "annual_report")
    assert (used["period"], used["url"], used["pages"]) == ("FY26", None, 2)
    assert (tmp_path / "out" / "docs" / "annual_report" / "p001.md").exists()
    source = next(s for s in registry.all() if s.url == "file:annual_report/mine.pdf#page=1")
    assert "widgets" in registry.passage(source.id) and registry.was_read(source.id)
    assert result["missing"] == ["transcript", "presentation", "shareholding", "results_file", "other_document"]


def test_nothing_added_is_nothing_read_and_nothing_searched_for(tmp_path):
    """The search for documents was removed on 29 December 2026. It found too few, and sometimes the wrong one."""
    result = read(tmp_path)
    assert result["documents"] == [] and "annual_report" in result["missing"]
    assert json.loads((tmp_path / "out" / "pages.json").read_text()) == {}
    assert not hasattr(documents, "_search") and not hasattr(documents, "_download")


def test_documents_an_old_search_remembered_are_not_used(tmp_path):
    kept = tmp_path / "cache" / "found" / "ALPHA.json"
    kept.parent.mkdir(parents=True)
    kept.write_text(json.dumps([{"wanted": "annual_report", "url": "https://a.example/ar.pdf", "title": "Annual Report", "snippet": ""}]), encoding="utf-8")
    assert read(tmp_path)["documents"] == []


def test_the_users_own_folder_is_still_read(tmp_path):
    folder = tmp_path / "mine" / "ALPHA"
    folder.mkdir(parents=True)
    (folder / "ar.pdf").write_bytes(report())
    registry = SourceRegistry()
    [used] = of(read(tmp_path, registry, user_docs=tmp_path / "mine"), "used", "annual_report")
    assert used["url"] is None and registry.all()[0].url == "file:ar.pdf#page=1"


def test_a_long_page_is_split_so_each_part_fits_the_source_table(tmp_path):
    add(tmp_path, "annual_report", pdf(NAME, "Annual Report 2025-26", *[f"Line {i} " + "widgets and more " * 5 for i in range(150)]))
    registry = SourceRegistry()
    read(tmp_path, registry)
    parts = sorted((tmp_path / "out" / "docs" / "annual_report").glob("*.md"))
    assert len(parts) > 1 and all(len(p.read_text(encoding="utf-8")) <= 7500 for p in parts)
    assert len({s.url for s in registry.all()}) == len(parts)


def test_pages_from_an_earlier_reading_do_not_stay_behind(tmp_path):
    add(tmp_path, "annual_report", report())
    read(tmp_path)
    (tmp_path / "uploads" / "ALPHA" / "annual_report" / "mine.pdf").unlink()
    read(tmp_path)
    assert not (tmp_path / "out" / "docs").exists()


def test_the_source_table_survives_being_saved_and_loaded():
    registry = SourceRegistry()
    first = registry.add("file:my report.pdf#page=2", "My report")
    registry.add_passage(first, "text")
    registry.mark_read(first)
    loaded = SourceRegistry.load(json.loads(json.dumps(registry.dump())))
    assert loaded.passage(first) == "text" and loaded.was_read(first)
    assert loaded.add("https://a.example/x", "x") == "s2"
    for bad in ("javascript:alert(1)", "file://server/share/doc.pdf"):
        with pytest.raises(ValueError):
            registry.add(bad, "x")


# ---- what a file says it is ----

def test_a_transcript_that_never_says_so_is_dated_by_the_day_of_the_call(tmp_path):
    got = check(tmp_path, "transcript", pdf("Alpha Industries - Q3 CY26 Earnings", "October 28, 2026", "Welcome to Alpha Industries' limited call.", *CALL))
    assert (got["status"], got["period"]) == ("used", "Q2 FY27")


@pytest.mark.parametrize("written,period,old", [("30-09-2026", "Q2 FY27", False), ("31-03-2026", "Q4 FY26", True)])
def test_a_shareholding_pattern_dated_in_numbers(tmp_path, written, period, old):
    got = check(tmp_path, "shareholding", pdf("General information about company", f"Name of the company {NAME.upper()}", f"Quarter Ended {written}", "Shareholding pattern filed under Regulation 31"))
    assert (got["status"], got["period"], "not a recent quarter" in got["reason"]) == ("used", period, old)


def test_a_presentation_dated_by_month_belongs_to_the_quarter_before(tmp_path):
    assert check(tmp_path, "presentation", pdf(NAME, "Investor Presentation", "November 2026", "We make widgets."))["period"] == "Q2 FY27"


def test_a_sister_company_with_a_similar_name_is_still_refused(tmp_path):
    body = pdf("Alpha Industries Housing Limited", "Annual Report 2025-26", "Alpha Industries Housing lends to home buyers.")
    assert check(tmp_path, "annual_report", body)["status"] == "wrong_company"


def test_an_annual_report_that_lists_the_shareholding_pattern_is_still_an_annual_report(tmp_path):
    assert check(tmp_path, "annual_report", pdf(NAME, "Annual Report 2025-26", "Contents", "Shareholding Pattern 45", "Accounts 90"))["status"] == "used"


def test_a_short_annual_report_is_taken_with_a_warning(tmp_path, monkeypatch):
    """A meeting notice mentions the annual report too. The person chose the file, so it is their call."""
    monkeypatch.setattr(documents, "MIN_REPORT_PAGES", REAL_MINIMUM)
    got = check(tmp_path, "annual_report", pdf(NAME, "NOTICE OF THE 32ND ANNUAL GENERAL MEETING", "Annual Report 2025-26", pages=29))
    assert got["status"] == "used" and "only 29 pages" in got["reason"]


@pytest.mark.parametrize("kind", ["transcript", "other_document"])
@pytest.mark.parametrize("sign", ["RATING ACCUMULATE | CMP INR 1,154 | TP INR 1,200", "Report is AI-generated and may contain inaccuracies."])
def test_a_document_made_by_someone_else_is_refused_and_says_so(tmp_path, sign, kind):
    got = check(tmp_path, kind, pdf(sign, NAME, "Transcript of the earnings call", "For the quarter ended September 30, 2026"))
    assert got["status"] == "wrong_kind" and "someone else" in got["reason"]


def test_a_job_title_before_the_name_is_not_another_company(tmp_path):
    body = pdf("Alpha Q2 FY27 Earnings Call Transcript", "October 28, 2026", "Chairman & Managing Director, Alpha Industries Ltd.", "Chief Financial Officer, Alpha Industries Ltd.", *CALL)
    assert check(tmp_path, "transcript", body)["status"] == "used"


def test_a_report_with_a_picture_for_a_cover_is_known_and_dated_by_its_pages(tmp_path):
    """Britannia's own report: its opening pages carry a slogan, not the name or the year."""
    slogans, inside = ["BUILDING FOR THE FUTURE", "Rooted in today. " * 4], ["ALPHA INDUSTRIES LIMITED | Annual Report 2025-26", "We made more widgets."]
    got = check(tmp_path, "annual_report", make_pdf([(PORTRAIT, lines(50, 60, *(slogans if n < 12 else inside))) for n in range(40)]))
    assert (got["status"], got["period"], got["reason"]) == ("used", "FY26", "You added it.")


def test_a_report_without_accounts_is_said_to_be_partial(tmp_path):
    """Sun Pharma: the board's report alone passed as the annual report, so cash and audit stayed blank."""
    add(tmp_path, "annual_report", book([NAME, "Annual Report 2025-26"], [NAME, "The board's report."]))
    assert NO_ACCOUNTS in of(read(tmp_path), "used", "annual_report")[0]["reason"]
    whole = make_pdf([(PORTRAIT, lines(50, 60, *page)) for page in ([NAME, "Annual Report 2025-26"], [NAME, "The board's report."], [NAME, "Cash flows from operating activities 12"])])
    add(tmp_path, "annual_report", whole)
    assert NO_ACCOUNTS not in of(read(tmp_path), "used", "annual_report")[0]["reason"]


# ---- found by the paid run on car-parts companies of 25 December 2026 ----

EURO = f"{NAME} group sales revenue rose to 91.0 billion euros in 2025, and EBIT was 1.8 billion euros."
RUPEE = f"{NAME} revenue from operations rose to Rs. 19,000 crore, against 18,087 crore the year before."


def test_a_foreign_parents_report_is_refused_though_it_carries_the_name(tmp_path):
    """Bosch Limited was judged on the annual report of its German parent, in euros."""
    got = check(tmp_path, "annual_report", book([NAME, "Annual Report 2025-26"], [EURO]))
    assert got["status"] == "wrong_company" and "euros, not rupees" in got["reason"]


@pytest.mark.parametrize("inside", [RUPEE, f"{RUPEE} Exports were 200 million US dollars.", f"{NAME} had a good year, with new plants and people."])
def test_a_report_in_rupees_or_with_no_money_in_words_is_not_taken_for_a_parents(tmp_path, inside):
    assert check(tmp_path, "annual_report", book([NAME, "Annual Report 2025-26"], [inside]))["status"] == "used"


# ---- anything else the person has ----

def test_any_other_document_of_the_company_is_taken_and_read(tmp_path):
    rating = pdf("Alpha Industries Limited: ratings reaffirmed", "November 12, 2026", "The rating rests on its annual report and its steady widget sales.")
    add(tmp_path, "other_document", rating, "rating.pdf")
    registry = SourceRegistry()
    [used] = of(read(tmp_path, registry), "used", "other_document")
    assert (used["title"], used["reason"]) == ("rating.pdf", "You added it.")
    assert set(json.loads((tmp_path / "out" / "pages.json").read_text()).values()) == {"other_document"}


def test_another_companys_paper_is_refused_there_too_and_an_undated_one_is_fine(tmp_path):
    assert check(tmp_path, "other_document", pdf("Beta Chemicals Limited", "Credit rating letter"))["status"] == "wrong_company"
    assert check(tmp_path, "other_document", pdf(NAME, "Our plants and products"))["reason"] == "You added it."


def test_three_other_documents_are_read_at_most(tmp_path):
    for n in range(4):
        add(tmp_path, "other_document", pdf(NAME, f"Plant visit note {n}"), f"{n}.pdf")
    assert len(of(read(tmp_path), "used", "other_document")) == 3
