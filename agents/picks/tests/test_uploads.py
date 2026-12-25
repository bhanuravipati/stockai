import json
import subprocess
import sys
from datetime import date, datetime

import pytest
from make_docs import make_xlsx
from test_documents import NAME, PORTRAIT, TODAY, Backend, lines, make_pdf, of, pdf, report, transcript
from sentiment_agent.sources import SourceRegistry

from picks_agent.documents import check_upload, find


def check(tmp_path, body, kind="annual_report"):
    path = tmp_path / "x.pdf"
    path.write_bytes(body)
    return check_upload(path, "mine.pdf", kind, "ALPHA", NAME, TODAY)


def test_a_right_file_is_used(tmp_path):
    got = check(tmp_path, report())
    assert (got["status"], got["period"], got["title"], got["url"], got["pages"]) == ("used", "FY26", "mine.pdf", None, 2)


def test_a_file_naming_another_company_is_refused(tmp_path):
    got = check(tmp_path, report(company="Beta Chemicals Limited"))
    assert got["status"] == "wrong_company" and "Beta Chemicals" in got["reason"]


def test_a_filing_that_names_nobody_is_trusted_because_the_person_added_it(tmp_path):
    body = pdf("Shareholding Pattern: Quarter ending: September 2026", "Whether the Listed Entity has issued any warrants? No")
    got = check(tmp_path, body, "shareholding")
    assert got["status"] == "used" and "does not name" in got["reason"]


def test_a_file_added_in_the_wrong_place_says_where_it_belongs(tmp_path):
    got = check(tmp_path, transcript(), "annual_report")
    assert got["status"] == "wrong_kind" and "earnings-call transcript" in got["reason"]


def test_the_wrong_company_is_said_before_the_wrong_place(tmp_path):
    """Moving another company's file to its right place would not help."""
    got = check(tmp_path, report(company="Beta Chemicals Limited"), "transcript")
    assert got["status"] == "wrong_company" and "Beta Chemicals" in got["reason"]


def test_an_older_file_is_used_and_said_to_be_old(tmp_path):
    got = check(tmp_path, report(year="2021-22"))
    assert got["status"] == "used" and "FY22" in got["reason"]


@pytest.mark.parametrize("body", [make_pdf([(PORTRAIT, [])]), b"%PDF-1.4 broken"])
def test_a_scan_or_a_damaged_file_is_unreadable_in_plain_words(tmp_path, body):
    got = check(tmp_path, body)
    assert got["status"] == "unreadable" and got["reason"] and "x.pdf" not in got["reason"]


def test_added_files_come_first_and_are_not_searched_for(tmp_path):
    folder = tmp_path / "uploads" / "ALPHA" / "annual_report"
    folder.mkdir(parents=True)
    (folder / "mine.pdf").write_bytes(report())
    registry = SourceRegistry()
    backend = Backend({"https://a.example/ar.pdf": ("Alpha Industries Annual Report 2025-26", report())})
    result = find("ALPHA", NAME, TODAY, backend, tmp_path / "out", tmp_path / "cache", tmp_path / "none", registry, uploads=tmp_path / "uploads")
    [used] = of(result, "used", "annual_report")
    assert used["title"] == "mine.pdf" and "annual_report" not in result["missing"]
    assert json.loads((tmp_path / "out" / "pages.json").read_text())[registry.all()[0].id] == "annual_report"


def test_a_file_already_read_is_not_parsed_again(tmp_path, monkeypatch):
    from picks_agent import documents

    backend = Backend({"https://a.example/ar.pdf": ("Alpha Industries Annual Report 2025-26", report())})
    args = (NAME, TODAY, backend, tmp_path / "out", tmp_path / "cache", tmp_path / "none")
    first = find("ALPHA", *args, SourceRegistry())
    monkeypatch.setattr(documents, "parse_pdf", lambda *_: 1 / 0)
    assert of(find("ALPHA", *args, SourceRegistry()), "used") == of(first, "used")


def test_the_command_checks_one_file(tmp_path):
    path = tmp_path / "u.pdf"
    path.write_bytes(transcript())
    data = {"symbol": "ALPHA", "name": NAME, "exchange": "NSE", "today": "2026-12-22", "check": {"kind": "transcript", "path": str(path), "title": "call.pdf"}}
    done = subprocess.run([sys.executable, "-m", "picks_agent.documents"], input=json.dumps(data), capture_output=True, text=True, timeout=60)
    assert done.returncode == 0, done.stderr
    assert json.loads(done.stdout)["status"] == "used"


def test_two_undated_transcripts_are_both_kept(tmp_path):
    folder = tmp_path / "uploads" / "ALPHA" / "transcript"
    folder.mkdir(parents=True)
    for n in (1, 2):
        (folder / f"{n}.pdf").write_bytes(pdf(NAME, "Transcript of the Earnings Conference Call", f"Call number {n}, welcome."))
    backend = Backend({"https://a.example/t.pdf": ("Alpha Industries earnings call transcript", transcript())})
    result = find("ALPHA", NAME, TODAY, backend, tmp_path / "out", tmp_path / "cache", tmp_path / "none", SourceRegistry(), uploads=tmp_path / "uploads")
    assert sorted(d["title"] for d in of(result, "used", "transcript")) == ["1.pdf", "2.pdf"]


HOLDERS = [["Category", "Jun 2026", "Sep 2026"], ["Promoters", 61.2, 60.9], ["Public", 38.8, 39.1], ["Beta Life Insurance Company Limited", 2.1, 2.4]]


def sheet(tmp_path, rows, kind="shareholding", name="x.xlsx"):
    path = tmp_path / name
    path.write_bytes(make_xlsx({"Sheet1": rows}))
    return check_upload(path, "mine.xlsx", kind, "ALPHA", NAME, TODAY)


def test_a_shareholding_pattern_can_be_an_excel_file(tmp_path):
    got = sheet(tmp_path, [[f"{NAME}: shareholding pattern"], *HOLDERS])
    assert (got["status"], got["period"], got["pages"], got["reason"]) == ("used", "Q2 FY27", 1, "You added it.")


def test_a_big_holder_is_not_mistaken_for_the_company(tmp_path):
    got = sheet(tmp_path, HOLDERS)
    assert got["status"] == "used" and "does not name" in got["reason"]


def test_an_excel_file_of_another_company_or_of_something_else_is_refused(tmp_path):
    assert sheet(tmp_path, [["Beta Chemicals Limited"], *HOLDERS])["status"] == "wrong_company"
    assert sheet(tmp_path, [[NAME], ["Sales", 10, 12]])["status"] == "wrong_kind"
    assert sheet(tmp_path, [[NAME], *HOLDERS], kind="annual_report")["status"] == "wrong_kind"


def test_an_excel_date_cell_is_read(tmp_path):
    assert sheet(tmp_path, [[NAME, datetime(2026, 9, 30)], *[r[:1] + r[2:] for r in HOLDERS[1:]]])["period"] == "Q2 FY27"


def test_an_added_excel_file_reaches_the_agent_as_text(tmp_path):
    folder = tmp_path / "uploads" / "ALPHA" / "shareholding"
    folder.mkdir(parents=True)
    (folder / "holders.xlsx").write_bytes(make_xlsx({"Sheet1": [[NAME], *HOLDERS]}))
    out = tmp_path / "out"
    got = find("ALPHA", NAME, TODAY, Backend({}), out, tmp_path / "cache", tmp_path / "none", SourceRegistry(), uploads=tmp_path / "uploads")
    assert [d["title"] for d in got["documents"] if d["status"] == "used"] == ["holders.xlsx"]
    text = (out / "docs" / "shareholding" / "p001.md").read_text(encoding="utf-8")
    assert "Promoters | 61.2 | 60.9" in text and "Category | Jun 2026 | Sep 2026" in text


def test_a_page_says_whether_it_is_of_the_whole_group_or_the_parent_alone(tmp_path):
    """Read from the heading; without it "sales fell 39%" of the parent looks like the group's."""
    folder = tmp_path / "uploads" / "ALPHA" / "annual_report"
    folder.mkdir(parents=True)
    pages = [["Alpha Industries Limited", "Annual Report 2025-26"]] + [
        [f"{basis} Statement of Profit and Loss", "Revenue from operations 1,000 900 for the year ended 31 March 2026"] for basis in ("Standalone", "Consolidated")
    ]
    (folder / "mine.pdf").write_bytes(make_pdf([(PORTRAIT, lines(50, 60, *(p + ["More words about the business of the company."] * 5))) for p in pages]))
    for _ in range(2):  # the second time from the kept pages
        registry = SourceRegistry()
        find("ALPHA", NAME, TODAY, Backend({}), tmp_path / "out", tmp_path / "cache", tmp_path / "none", registry, uploads=tmp_path / "uploads")
        assert [s.title.split("page ")[1] for s in registry.all()] == ["1", "2 (standalone accounts)", "3 (consolidated accounts)"]
