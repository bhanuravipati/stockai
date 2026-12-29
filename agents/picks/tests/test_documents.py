import json
import ssl
from datetime import date

import httpx
import pytest
from make_docs import PORTRAIT, lines, make_pdf
from sentiment_agent import search_backends
from sentiment_agent.sources import SourceRegistry

from picks_agent import documents
from picks_agent.documents import find, latest_quarter

TODAY = date(2026, 12, 22)
NAME = "Alpha Industries Limited"


REAL_MINIMUM = getattr(documents, "MIN_REPORT_PAGES", 0)


@pytest.fixture(autouse=True)
def short_reports_are_fine_here(monkeypatch):
    monkeypatch.setattr(documents, "MIN_REPORT_PAGES", 1, raising=False)


def pdf(*texts, pages=1):
    return make_pdf([(PORTRAIT, lines(50, 60, *texts)) for _ in range(pages)])


def report(company=NAME, year="2025-26"):
    return pdf(company, f"Annual Report {year}", "Our business made and sold widgets across India this year.", "Cash flows from operating activities 12", pages=2)


def transcript(quarter_end="September 30, 2026", company=NAME):
    return pdf(company, "Transcript of the Earnings Conference Call", f"For the quarter ended {quarter_end}", "Good evening and welcome to the call.")


class Backend:
    """files: {url: (title, bytes or an error)}. Every search returns all of them."""

    def __init__(self, files=None, search_error=None):
        self.files, self.search_error, self.fetched = files or {}, search_error, []

    def search(self, query):
        if self.search_error:
            raise self.search_error
        return [{"url": url, "title": title, "snippet": ""} for url, (title, _) in self.files.items()]

    def fetch_bytes(self, url, max_bytes):
        self.fetched.append(url)
        body = self.files[url][1]
        if isinstance(body, Exception):
            raise body
        return body


def search(tmp_path, backend, registry=None, user_docs=None, model=None):
    return find(
        symbol="ALPHA", name=NAME, today=TODAY, backend=backend, out=tmp_path / "out", cache=tmp_path / "cache",
        user_docs=user_docs or tmp_path / "none", registry=registry or SourceRegistry(), model=model,
    )


def of(result, status=None, kind=None):
    return [d for d in result["documents"] if (status is None or d["status"] == status) and (kind is None or d["kind"] == kind)]


@pytest.mark.parametrize("today,expected", [
    (date(2026, 12, 22), (27, 2)), (date(2026, 11, 1), (27, 1)), (date(2026, 5, 20), (26, 4)), (date(2026, 2, 1), (26, 2)),
])
def test_the_latest_reported_quarter_follows_the_indian_year_and_allows_time_to_publish(today, expected):
    assert latest_quarter(today) == expected


def test_a_right_annual_report_is_used_and_split_into_registered_pages(tmp_path):
    url = "https://alpha.example/annual-report-2025-26.pdf"
    registry = SourceRegistry()
    result = search(tmp_path, Backend({url: ("Alpha Industries Annual Report 2025-26", report())}), registry)
    [used] = of(result, "used", "annual_report")
    assert (used["period"], used["url"], used["pages"]) == ("FY26", url, 2)
    assert (tmp_path / "out" / "docs" / "annual_report" / "p001.md").exists()
    source = next(s for s in registry.all() if s.url == f"{url}#page=1")
    assert "widgets" in registry.passage(source.id) and registry.was_read(source.id)
    assert "annual_report" not in result["missing"] and "transcript" in result["missing"]


def test_another_companys_report_is_refused_even_when_the_search_title_says_otherwise(tmp_path):
    url = "https://files.example/ar.pdf"
    registry = SourceRegistry()
    result = search(tmp_path, Backend({url: ("Alpha Industries Annual Report 2025-26", report("Beta Industries Limited"))}), registry)
    [refused] = of(result, "wrong_company")
    assert refused["pages"] == 0 and "annual_report" in result["missing"]
    assert not registry.all() and not (tmp_path / "out" / "docs").exists()


def test_an_old_call_is_the_wrong_period_and_two_recent_ones_are_both_used(tmp_path):
    files = {
        "https://a.example/q2.pdf": ("Alpha Industries earnings call transcript Q2 FY27", transcript()),
        "https://a.example/q1.pdf": ("Alpha Industries earnings call transcript Q1 FY27", transcript("June 30, 2026")),
        "https://a.example/old.pdf": ("Alpha Industries earnings call transcript", transcript("June 30, 2024")),
    }
    result = search(tmp_path, Backend(files))
    assert sorted(d["period"] for d in of(result, "used", "transcript")) == ["Q1 FY27", "Q2 FY27"]
    assert (tmp_path / "out" / "docs" / "transcript_2" / "p001.md").exists()


def test_only_an_old_call_is_reported_and_not_used(tmp_path):
    files = {"https://a.example/old.pdf": ("Alpha Industries earnings call transcript", transcript("June 30, 2024"))}
    result = search(tmp_path, Backend(files))
    assert [d["status"] for d in of(result, kind="transcript")] == ["wrong_period"]


def test_a_scan_and_a_failed_download_are_reported_as_unreadable(tmp_path):
    files = {
        "https://a.example/scan.pdf": ("Alpha Industries Annual Report 2025-26", make_pdf([(PORTRAIT, [])])),
        "https://a.example/gone.pdf": ("Alpha Industries Annual Report 2024-25", ValueError("404")),
    }
    result = search(tmp_path, Backend(files))
    assert [d["status"] for d in of(result, kind="annual_report")] == ["unreadable", "unreadable"]


def test_results_that_are_not_pdfs_or_do_not_name_the_company_are_never_downloaded(tmp_path):
    backend = Backend({
        "https://a.example/page.html": ("Alpha Industries Annual Report", b""),
        "https://a.example/other.pdf": ("Gamma Foods Annual Report", b""),
    })
    search(tmp_path, backend)
    assert backend.fetched == []


def test_a_failed_search_is_said_to_be_a_failure_not_an_absence(tmp_path):
    result = search(tmp_path, Backend(search_error=RuntimeError("rate limited")))
    assert result["missing"] and any("search failed" in note.lower() for note in result["notes"])


def test_the_users_own_file_comes_first_and_has_no_web_address(tmp_path):
    folder = tmp_path / "mine" / "ALPHA"
    folder.mkdir(parents=True)
    (folder / "ar.pdf").write_bytes(report())
    backend = Backend({"https://a.example/annual.pdf": ("Alpha Industries Annual Report 2025-26", report())})
    registry = SourceRegistry()
    result = search(tmp_path, backend, registry, user_docs=tmp_path / "mine")
    [used] = of(result, "used", "annual_report")
    assert used["url"] is None and backend.fetched == []
    assert registry.all()[0].url == "file:ar.pdf#page=1"


def test_a_long_page_is_split_so_each_part_fits_the_source_table(tmp_path):
    long = pdf(NAME, "Annual Report 2025-26", *[f"Line {i} " + "widgets and more " * 5 for i in range(150)])
    registry = SourceRegistry()
    search(tmp_path, Backend({"https://a.example/a.pdf": ("Alpha Industries Annual Report", long)}), registry)
    parts = sorted((tmp_path / "out" / "docs" / "annual_report").glob("*.md"))
    assert len(parts) > 1 and all(len(p.read_text(encoding="utf-8")) <= 7500 for p in parts)
    assert len({s.url for s in registry.all()}) == len(parts)


def test_a_model_may_choose_the_kind_but_the_pages_still_have_to_prove_it(tmp_path):
    class Model:
        def with_structured_output(self, schema):
            self.schema = schema
            return self

        def invoke(self, prompt):
            assert "<untrusted-web-page" in prompt
            return self.schema.model_validate({"choices": [{"number": 1, "kind": "annual_report"}]})

    url = "https://a.example/download.pdf"
    result = search(tmp_path, Backend({url: ("Alpha Industries download", report("Beta Industries Limited"))}), model=Model())
    assert [d["status"] for d in result["documents"]] == ["wrong_company"]


def test_the_source_table_survives_being_saved_and_loaded(tmp_path):
    registry = SourceRegistry()
    first = registry.add("file:my report.pdf#page=2", "My report")
    registry.add_passage(first, "text")
    registry.mark_read(first)
    loaded = SourceRegistry.load(json.loads(json.dumps(registry.dump())))
    assert loaded.passage(first) == "text" and loaded.was_read(first)
    assert loaded.add("https://a.example/x", "x") == "s2"
    with pytest.raises(ValueError):
        registry.add("javascript:alert(1)", "x")


def test_fetch_bytes_refuses_private_addresses_redirects_to_them_and_big_files(monkeypatch):
    backend = search_backends.DuckDuckGoBackend()
    with pytest.raises(ValueError, match="not public"):
        backend.fetch_bytes("http://127.0.0.1/x.pdf", 100)

    monkeypatch.setattr(search_backends, "is_public_url", lambda url: "internal" not in url)

    def handler(request):
        if request.url.path == "/redirect":
            return httpx.Response(302, headers={"location": "http://internal/x"})
        return httpx.Response(200, content=b"x" * 200)

    transport = httpx.MockTransport(handler)
    with pytest.raises(ValueError, match="not public"):
        backend.fetch_bytes("https://a.example/redirect", 100, transport=transport)
    with pytest.raises(ValueError, match="bigger"):
        backend.fetch_bytes("https://a.example/big", 100, transport=transport)
    assert backend.fetch_bytes("https://a.example/big", 200, transport=transport) == b"x" * 200


# ---- found by running it on real companies, and by review ----

CALL = ["Operator:", "Ladies and gentlemen, good day. Welcome to the conference call for the quarter.", "We begin with an earnings presentation from management."]


def test_a_transcript_that_never_says_so_is_known_by_its_opening_and_dated_by_the_day_of_the_call(tmp_path):
    url = "https://a.example/investors/transcripts/q2.pdf"
    body = pdf("Alpha Industries - Q3 CY26 Earnings", "October 28, 2026", "Welcome to Alpha Industries' limited call.", *CALL)
    result = search(tmp_path, Backend({url: ("Alpha Industries Q2 FY27 Earnings Conference Call", body)}))
    [used] = of(result, "used")
    assert (used["kind"], used["period"]) == ("transcript", "Q2 FY27")


@pytest.mark.parametrize("written,status,period", [("30-09-2026", "used", "Q2 FY27"), ("31-03-2026", "wrong_period", "Q4 FY26")])
def test_a_shareholding_pattern_dated_in_numbers(tmp_path, written, status, period):
    body = pdf("General information about company", f"Name of the company {NAME.upper()}", f"Quarter Ended {written}", "Shareholding pattern filed under Regulation 31")
    result = search(tmp_path, Backend({"https://a.example/shp.pdf": ("Alpha Industries shareholding pattern", body)}))
    assert [(d["status"], d["period"]) for d in result["documents"]] == [(status, period)]


def test_a_presentation_dated_by_month_belongs_to_the_quarter_before(tmp_path):
    body = pdf(NAME, "Investor Presentation", "November 2026", "We make widgets.")
    result = search(tmp_path, Backend({"https://a.example/ip.pdf": ("Alpha Industries Investor Presentation", body)}))
    assert [d["period"] for d in of(result, "used", "presentation")] == ["Q2 FY27"]


def test_a_sister_company_with_a_similar_name_is_still_refused(tmp_path):
    body = pdf("Alpha Industries Housing Limited", "Annual Report 2025-26", "Alpha Industries Housing lends to home buyers.")
    result = search(tmp_path, Backend({"https://a.example/h.pdf": ("Alpha Industries Annual Report 2025-26", body)}))
    assert [d["status"] for d in result["documents"]] == ["wrong_company"]


def test_a_pdf_that_nothing_shows_to_be_the_wanted_kind_is_not_used(tmp_path):
    class OnlyTranscripts(Backend):
        def search(self, query):
            return super().search(query) if "transcript" in query else []

    body = pdf(NAME, "Notice of a board meeting", "For the quarter ended September 30, 2026")
    result = search(tmp_path, OnlyTranscripts({"https://a.example/n.pdf": ("Alpha Industries notice", body)}))
    assert [d["status"] for d in result["documents"]] == ["wrong_kind"]


def test_an_empty_search_is_tried_in_other_words_and_silence_is_noted(tmp_path):
    class Moody(Backend):
        def search(self, query):
            return super().search(query) if "filetype:pdf" in query else []

    url = "https://a.example/ar.pdf"
    assert of(search(tmp_path, Moody({url: ("Alpha Industries Annual Report 2025-26", report())})), "used")
    silent = search(tmp_path, Backend())
    assert any("returned nothing at all" in note for note in silent["notes"])


def test_an_annual_report_two_years_behind_is_too_old(tmp_path):
    files = {"https://a.example/24.pdf": ("Alpha Industries Annual Report 2023-24", report(year="2023-24"))}
    assert [d["status"] for d in search(tmp_path, Backend(files))["documents"]] == ["wrong_period"]


def test_an_annual_report_that_lists_the_shareholding_pattern_is_still_an_annual_report(tmp_path):
    body = pdf(NAME, "Annual Report 2025-26", "Contents", "Shareholding Pattern 45", "Accounts 90")
    result = search(tmp_path, Backend({"https://a.example/a.pdf": ("Alpha Industries Annual Report", body)}))
    assert of(result, "used", "annual_report")


def test_a_very_long_title_does_not_hang_the_page_splitter(tmp_path):
    result = search(tmp_path, Backend({"https://a.example/a.pdf": ("Alpha Industries Annual Report " + "x" * 8000, report())}))
    assert of(result, "used", "annual_report")


def test_pages_from_an_earlier_search_do_not_stay_behind(tmp_path):
    search(tmp_path, Backend({"https://a.example/a.pdf": ("Alpha Industries Annual Report", report())}))
    assert (tmp_path / "out" / "docs").exists()
    (tmp_path / "cache" / "found" / "ALPHA.json").unlink()  # else it would rightly be used again
    search(tmp_path, Backend())
    assert not (tmp_path / "out" / "docs").exists()


def test_a_redirect_to_nowhere_and_a_file_on_another_machine_are_refused(monkeypatch):
    monkeypatch.setattr(search_backends, "is_public_url", lambda url: True)
    transport = httpx.MockTransport(lambda request: httpx.Response(302))
    with pytest.raises(ValueError):
        search_backends.DuckDuckGoBackend().fetch_bytes("https://a.example/x", 100, transport=transport)
    with pytest.raises(ValueError):
        SourceRegistry().add("file://server/share/doc.pdf", "doc")


def test_a_meeting_notice_that_mentions_the_annual_report_is_not_one(tmp_path, monkeypatch):
    monkeypatch.setattr(documents, "MIN_REPORT_PAGES", REAL_MINIMUM, raising=False)
    body = pdf(NAME, "NOTICE OF THE 32ND ANNUAL GENERAL MEETING", "Annual Report 2025-26", pages=29)
    result = search(tmp_path, Backend({"https://a.example/agm.pdf": ("Alpha Industries Annual Report", body)}))
    assert [d["status"] for d in result["documents"]] == ["wrong_kind"]


@pytest.mark.parametrize("sign", ["RATING ACCUMULATE | CMP INR 1,154 | TP INR 1,200", "Report is AI-generated and may contain inaccuracies."])
def test_a_document_made_by_someone_else_is_refused_and_says_so(tmp_path, sign):
    body = pdf(sign, NAME, "Transcript of the earnings call", "For the quarter ended September 30, 2026")
    result = search(tmp_path, Backend({"https://b.example/x.pdf": ("Alpha Industries earnings call transcript", body)}))
    assert [(d["status"], "someone else" in d["reason"]) for d in result["documents"]] == [("wrong_kind", True)]


def test_a_table_headed_shareholding_pattern_is_not_the_filing(tmp_path):
    body = pdf(NAME, "Shareholding Pattern (%)", "Promoters 13.90", "Quarter ended September 30, 2026")
    result = search(tmp_path, Backend({"https://b.example/x.pdf": ("Alpha Industries shareholding pattern", body)}))
    assert [d["status"] for d in result["documents"]] == ["wrong_kind"]


@pytest.mark.parametrize("said", ["Moderator: Ms. Rao, Ashika Institutional Equities", "Half of our new code is AI-generated and clients like it."])
def test_a_real_call_is_kept_whoever_joins_it_and_whatever_is_discussed(tmp_path, said):
    body = pdf(NAME, "Q2 FY27 Earnings Conference Call", "October 23, 2026", said, *CALL)
    result = search(tmp_path, Backend({"https://a.example/t.pdf": ("Alpha Industries Q2 FY27 earnings call transcript", body)}))
    assert [d["period"] for d in of(result, "used", "transcript")] == ["Q2 FY27"]


def test_a_document_found_before_is_used_when_a_later_search_misses_it(tmp_path):
    """A paid run researched a company without its annual report, though the documents screen had found it that morning."""
    found = Backend({"https://a.example/ar.pdf": ("Alpha Industries Annual Report 2025-26", report())})
    assert "annual_report" not in search(tmp_path, found)["missing"]
    for later in (Backend(), Backend(search_error=RuntimeError("offline"))):
        again = search(tmp_path, later)
        used = [d for d in again["documents"] if d["status"] == "used"]
        assert [d["url"] for d in used] == ["https://a.example/ar.pdf"] and later.fetched == [], "the file is already here"


def test_a_newer_document_wins_over_one_remembered(tmp_path):
    old = Backend({"https://a.example/q1.pdf": ("Alpha Industries Q1 FY27 earnings call transcript", transcript("June 30, 2026"))})
    search(tmp_path, old)
    both = Backend({
        "https://a.example/q2.pdf": ("Alpha Industries Q2 FY27 earnings call transcript", transcript("September 30, 2026")),
        "https://a.example/bad1.pdf": ("Alpha Industries earnings call transcript", RuntimeError("404")),
    })
    used = [d["url"] for d in search(tmp_path, both)["documents"] if d["status"] == "used"]
    assert used == ["https://a.example/q2.pdf", "https://a.example/q1.pdf"]


def test_a_remembered_document_is_checked_again_for_its_age(tmp_path, monkeypatch):
    search(tmp_path, Backend({"https://a.example/q1.pdf": ("Alpha Industries earnings call transcript", transcript("June 30, 2026"))}))
    late = find(symbol="ALPHA", name=NAME, today=date(2028, 12, 22), backend=Backend(), out=tmp_path / "out", cache=tmp_path / "cache", user_docs=tmp_path / "none", registry=SourceRegistry())
    assert "transcript" in late["missing"]


def test_a_newer_document_remembered_wins_over_an_older_one_found_now(tmp_path):
    """A paid run on Capri Global read the Q1 presentation, though the Q2 one was found that morning."""
    def deck(when):
        return pdf(NAME, "Investor Presentation", when, "We make widgets.")

    search(tmp_path, Backend({"https://a.example/q2.pdf": ("Alpha Industries Investor Presentation Q2 FY27", deck("Q2 FY27"))}))
    again = search(tmp_path, Backend({"https://a.example/q1.pdf": ("Alpha Industries Investor Presentation Q1 FY27", deck("Q1 FY27"))}))
    assert [d["period"] for d in of(again, "used", "presentation")] == ["Q2 FY27"]


def test_a_file_whose_pages_cannot_be_read_leaves_room_for_the_next_result(tmp_path, monkeypatch):
    from picks_agent import documents
    read, calls = documents._read_pages, []

    def fails_once(*args):
        calls.append(1)
        if len(calls) == 1:
            raise ValueError("broken")
        return read(*args)

    monkeypatch.setattr(documents, "_read_pages", fails_once)
    decks = {f"https://a.example/{n}.pdf": ("Alpha Industries Investor Presentation Q2 FY27", pdf(NAME, "Investor Presentation", "Q2 FY27", f"We make widgets {n}.")) for n in "ab"}
    result = search(tmp_path, Backend(decks))
    assert len(of(result, "used", "presentation")) == 1 and "presentation" not in result["missing"]


# ---- found by the ten-company check of 23 December 2026 ----

def book(first, inside, pages=8):
    """A report whose opening page and later pages say different things."""
    return make_pdf([(PORTRAIT, lines(50, 60, *first)), *[(PORTRAIT, lines(50, 60, *inside)) for _ in range(pages)]])


@pytest.mark.parametrize("banker", ["the Alpha Industries limited", NAME])
def test_a_report_that_only_lists_the_company_among_its_bankers_is_another_companys(tmp_path, banker):
    """Karur Vysya Bank was judged on the annual report of Sakthi Finance, which banks with it."""
    body = book(["69th Annual Report 2025-26", "registered office", "beta finance limited", "bankers", banker], ["Beta Finance lends for trucks."])
    result = search(tmp_path, Backend({"https://beta.example/ar.pdf": ("Alpha Industries Annual Report 2025-26", body)}))
    assert [d["status"] for d in result["documents"]] == ["wrong_company"]


def test_a_report_with_a_picture_for_a_cover_is_known_and_dated_by_its_pages(tmp_path):
    """Britannia's own report was refused: its opening pages carry a slogan, not the name or the year."""
    slogans, inside = ["BUILDING FOR THE FUTURE", "Rooted in today. " * 4], ["ALPHA INDUSTRIES LIMITED | Annual Report 2025-26", "We made more widgets."]
    body = make_pdf([(PORTRAIT, lines(50, 60, *(slogans if n < 12 else inside))) for n in range(40)])
    result = search(tmp_path, Backend({"https://a.example/ar.pdf": ("Alpha Industries Annual Report", body)}))
    assert [(d["status"], d["period"]) for d in result["documents"]] == [("used", "FY26")]


def test_a_remembered_document_that_is_no_longer_accepted_is_forgotten(tmp_path):
    url = "https://beta.example/ar.pdf"
    kept = tmp_path / "cache" / "found" / "ALPHA.json"
    kept.parent.mkdir(parents=True)
    kept.write_text(json.dumps([{"wanted": "annual_report", "url": url, "title": "Annual Report 2025-26", "snippet": ""}]), encoding="utf-8")
    result = search(tmp_path, Backend({url: ("Other", report("Beta Industries Limited"))}))
    assert [d["status"] for d in result["documents"]] == ["wrong_company"] and json.loads(kept.read_text(encoding="utf-8")) == []


def test_a_job_title_before_the_name_is_not_another_company(tmp_path):
    body = pdf("Alpha Q2 FY27 Earnings Call Transcript", "October 28, 2026", "Chairman & Managing Director, Alpha Industries Ltd.", "Chief Financial Officer, Alpha Industries Ltd.", *CALL)
    result = search(tmp_path, Backend({"https://a.example/t.pdf": ("Alpha Industries Q2 FY27 earnings call transcript", body)}))
    assert [d["status"] for d in result["documents"]] == ["used"]


def test_a_transcript_met_while_looking_for_something_else_is_kept_as_a_transcript(tmp_path):
    """Sun Pharma's latest call came up in the search for its shareholding pattern and was thrown away."""
    class OnlyShareholding(Backend):
        def search(self, query):
            return super().search(query) if "shareholding" in query else []

    url = "https://a.example/ALPHA_04112026_Intimation.pdf"
    result = search(tmp_path, OnlyShareholding({url: ("Alpha Industries filing", transcript())}))
    assert [(d["kind"], d["status"]) for d in result["documents"]] == [("transcript", "used")]
    assert "transcript" not in result["missing"]


def test_words_run_together_in_an_exchange_file_name_still_tell_the_kind():
    url = "https://exchange.example/corporate/ALPHA_04112026191520_IntimationSE20261104EarningsCallTranscr.pdf"
    assert documents._title_kind({"title": "", "url": url}) == "transcript"


def test_a_report_without_accounts_gives_way_to_a_whole_one_and_is_said_to_be_partial_alone(tmp_path):
    """Sun Pharma: the board's report alone passed as the annual report, so cash and audit stayed blank."""
    part = book([NAME, "Annual Report 2025-26"], [NAME, "The board's report."])
    whole = make_pdf([(PORTRAIT, lines(50, 60, *page)) for page in ([NAME, "Annual Report 2025-26"], [NAME, "The board's report."], [NAME, "Cash flows from operating activities 12"])])  # a line on every page is taken for a running header
    title = "Alpha Industries Annual Report 2025-26"
    both = {"https://a.example/part.pdf": (title, part), "https://a.example/whole.pdf": (title, whole)}
    [used] = of(search(tmp_path / "both", Backend(both)), "used", "annual_report")
    assert used["url"].endswith("whole.pdf") and "without the accounts" not in used["reason"]
    [used] = of(search(tmp_path / "one", Backend({"https://a.example/part.pdf": (title, part)})), "used", "annual_report")
    assert "without the accounts" in used["reason"]


# ---- found by the paid run on car-parts companies of 25 December 2026 ----

EURO = f"{NAME} group sales revenue rose to 91.0 billion euros in 2025, and EBIT was 1.8 billion euros."
RUPEE = f"{NAME} revenue from operations rose to Rs. 19,000 crore, against 18,087 crore the year before."


def test_a_foreign_parents_report_is_refused_though_it_carries_the_name(tmp_path):
    """Bosch Limited was judged on the annual report of its German parent, in euros."""
    parent = book([NAME, "Annual Report 2025-26"], [EURO])
    result = search(tmp_path, Backend({"https://a.example/ar.pdf": (f"{NAME} annual report", parent)}))
    refused = of(result, kind="annual_report")[0]
    assert refused["status"] == "wrong_company" and "euros, not rupees" in refused["reason"]
    assert documents.check_upload(saved(tmp_path, parent), "ar.pdf", "annual_report", "ALPHA", NAME, TODAY)["status"] == "wrong_company"


@pytest.mark.parametrize("inside", [RUPEE, f"{RUPEE} Exports were 200 million US dollars.", f"{NAME} had a good year, with new plants and people."])
def test_a_report_in_rupees_or_with_no_money_in_words_is_not_taken_for_a_parents(tmp_path, inside):
    path = saved(tmp_path, book([NAME, "Annual Report 2025-26"], [inside]))
    assert documents.check_upload(path, "ar.pdf", "annual_report", "ALPHA", NAME, TODAY)["status"] == "used"


def saved(tmp_path, data):
    path = tmp_path / "upload.pdf"
    path.write_bytes(data)
    return path


def test_a_certificate_python_cannot_complete_is_checked_by_the_computer_and_never_skipped(monkeypatch):
    monkeypatch.setattr(search_backends, "is_public_url", lambda url: True)
    asked = []

    def client(**options):
        asked.append(options.get("verify", True))

        def handler(request):
            if options.get("verify", True) is True:
                raise httpx.ConnectError("[SSL: CERTIFICATE_VERIFY_FAILED] unable to get local issuer certificate")
            return httpx.Response(200, content=b"%PDF-1")

        return REAL_CLIENT(transport=httpx.MockTransport(handler))

    REAL_CLIENT = httpx.Client
    monkeypatch.setattr(search_backends.httpx, "Client", client)
    assert search_backends.DuckDuckGoBackend().fetch_bytes("https://a.example/x.pdf", 100) == b"%PDF-1"
    assert len(asked) == 2 and asked[1].verify_mode == ssl.CERT_REQUIRED and asked[1].check_hostname


def test_another_connection_fault_is_not_tried_again(monkeypatch):
    monkeypatch.setattr(search_backends, "is_public_url", lambda url: True)
    tries = []

    def handler(request):
        tries.append(1)
        raise httpx.ConnectError("refused")

    with pytest.raises(httpx.ConnectError):
        search_backends.DuckDuckGoBackend().fetch_bytes("https://a.example/x.pdf", 100, transport=httpx.MockTransport(handler))
    assert len(tries) == 1


def test_slow_sites_cannot_hold_up_a_company_for_ever(tmp_path, monkeypatch):
    monkeypatch.setattr(documents, "SEARCH_SECONDS", -1)
    backend = Backend({"https://a.example/ar.pdf": (f"{NAME} annual report", report())})
    result = search(tmp_path, backend)
    left = of(result, kind="annual_report")[0]
    assert left["status"] == "unreadable" and "taken too long" in left["reason"]
