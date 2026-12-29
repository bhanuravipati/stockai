from datetime import datetime

import pypdf
import pytest
from pypdf.errors import LimitReachedError

from equity_agent.ingestion.parser import (
    NoTextLayer,
    UnsupportedDocument,
    parse_document,
    parse_docx,
    parse_pdf,
    parse_text,
    parse_workbook,
)
from make_docs import PORTRAIT, SLIDE, SPREAD, lines, make_docx, make_pdf, make_xlsx

BODY = "This sentence is long enough to count as ordinary body text here."


def spread(left, right, numbers=None):
    texts = lines(50, 60, *left) + lines(650, 60, *right)
    if numbers:
        texts += [(20, 770, 9, str(numbers[0])), (1150, 770, 9, str(numbers[1]))]
    return (SPREAD, texts)


def test_spread_is_split_into_two_pages():
    pages = [spread([f"Left {i}", BODY, BODY], [f"Right {i}", BODY, BODY]) for i in range(4)]
    sections = parse_pdf(make_pdf(pages))
    assert len(sections) == 8
    assert [s.page for s in sections[:4]] == [1, 1, 2, 2]
    assert "Left 0" in sections[0].text and "Right 0" not in sections[0].text
    assert "Right 0" in sections[1].text
    assert len({s.section_id for s in sections}) == 8


def slide(title, *body, header="Investor Presentation Q1 FY 2020", footer=()):
    return (SLIDE, [(60, 40, 14, header), (60, 90, 40, title)] + lines(60, 160, *body, size=30, gap=44) + lines(60, 1000, *footer, size=14))


def test_wide_slide_is_not_split():
    wide = "A line of slide text that runs from the left edge across the middle of the slide and on to the right"
    sections = parse_pdf(make_pdf([slide("Our Results", wide), (SLIDE, lines(60, 60, "Thanks") + lines(1500, 60, "Contact"))]))
    assert len(sections) == 2
    assert "Thanks" in sections[1].text and "Contact" in sections[1].text


def test_repeated_header_is_dropped():
    sections = parse_pdf(make_pdf([slide(f"Topic {i}", f"Fact number {i} about the business") for i in range(5)]))
    assert all("Investor Presentation" not in s.text for s in sections)
    assert sections[3].title == "Topic 3"


def test_rupee_glyph_is_restored():
    text = parse_pdf(make_pdf([(PORTRAIT, lines(50, 60, BODY, "(H in millions)", "Paid H 4,321 and H12.5 in H1 FY 2027", "Vitamin H is fine"))]))[0].text
    assert "(₹ in millions)" in text
    assert "₹ 4,321" in text and "₹12.5" in text
    assert "H1 FY 2027" in text and "Vitamin H is" in text


@pytest.mark.parametrize(
    "marker, unit",
    [("(H in Mn)", "INR Mn"), ("(H Mn, unless stated)", "INR Mn"), ("(Rs. in crore)", "INR Cr"), ("(H in lakhs)", "INR Lakh"), ("(Rupees in millions)", "INR Mn")],
)
def test_unit_is_recorded(marker, unit):
    assert parse_pdf(make_pdf([slide("Balance Sheet", marker, "Total 1,234", "Active customers 6.86 Mn")]))[0].unit == unit


def test_mixed_units_are_none():
    assert parse_pdf(make_pdf([slide("Balance Sheet", "(H in Mn)", "Gold (H in Bn)", "Total 5")]))[0].unit is None
    assert parse_pdf(make_pdf([slide("People", "1,234 employees")]))[0].unit is None


def test_a_stated_unit_outranks_an_amount_in_prose():
    assert parse_pdf(make_pdf([slide("Balance Sheet", "(H in Mn)", "Fines of H 2 lakh were paid")]))[0].unit == "INR Mn"


def test_standalone_and_consolidated_are_marked():
    sections = parse_pdf(
        make_pdf(
            [
                slide("Financial Results", "Total 1", footer=["STANDALONEOUR FINANCIAL OVERVIEW"]),
                slide("Financial Results", "Total 2", footer=["CONSOLIDATED"]),
                slide("Standalone Results", "Total 3"),
                slide("Standalone Profitability", "Total 4", footer=["CONSOLIDATED"]),
                slide("Customers", "Standalone kiosks and consolidated statements are both mentioned in this body line"),
            ]
        )
    )
    assert [s.basis for s in sections] == ["standalone", "consolidated", "standalone", None, None]


def test_subsidiary_slide_names_its_entity():
    owner = [slide(f"Alpha Finance Limited", f"Update {i}") for i in range(4)]
    sections = parse_pdf(
        make_pdf(
            owner
            + [
                slide("Beta Money Limited", "Grew well"),
                slide("Financial Snapshot", "Stage III 1.2", footer=["BETA MONEY LIMITEDOUR SUBSIDIARIES"]),
                slide("Profit by company", "Beta Money Limited 1,200 14"),
            ]
        )
    )
    assert [s.entity for s in sections] == [None] * 4 + ["Beta Money Limited", "Beta Money Limited", None]


def test_contents_page_gives_chapters():
    contents = ["Index", "Chairman message 02", "Business review 03", "Business responsibility and", "sustainability report", "04", "Standalone 05", "Consolidated 06"]
    cover = (PORTRAIT, lines(50, 60, "Cover letter", BODY))
    pages = [cover, (PORTRAIT, lines(50, 60, *contents))]
    pages += [(PORTRAIT, lines(50, 60, f"Text of page {n}", BODY) + [(300, 820, 9, str(n))]) for n in range(1, 8)]
    sections = parse_pdf(make_pdf(pages))
    by_page = {s.page: s for s in sections}
    assert by_page[4].title.startswith("Chairman message")
    assert by_page[6].title.startswith("Business responsibility and sustainability report")
    assert (by_page[7].basis, by_page[8].basis, by_page[9].basis) == ("standalone", "consolidated", "consolidated")
    assert by_page[4].page == 4


def test_no_contents_or_headings_gives_one_section_per_page():
    sections = parse_pdf(make_pdf([(PORTRAIT, lines(50, 60, f"Plain page {i}", BODY)) for i in range(3)]))
    assert [s.page for s in sections] == [1, 2, 3]
    assert all(s.title for s in sections)


def test_long_page_is_split_under_the_limit():
    sections = parse_text((("word " * 20 + "\n") * 400).encode())
    assert len(sections) > 1 and all(len(s.text) <= 12_000 for s in sections)


def test_scanned_pdf_raises_no_text_layer():
    with pytest.raises(NoTextLayer):
        parse_pdf(make_pdf([(PORTRAIT, []) for _ in range(3)]))


D1, D2 = datetime(2025, 3, 31), datetime(2026, 3, 31)
Q1, Q2 = datetime(2026, 6, 30), datetime(2026, 9, 30)
SCREENER = [
    ["COMPANY NAME", "ALPHA FINANCE LTD"],
    ["META"],
    ["Current Price", 2465],
    ["PROFIT & LOSS"],
    ["Report Date", D1, D2],
    ["Sales", 100.5, 120.25],
    ["Raw Material Cost", None, None],
    ["Net profit", 10, None],
    ["Quarters"],
    ["Report Date", Q1, Q2],
    ["Sales", 30, 31],
    ["BALANCE SHEET"],
    ["Report Date", D1, D2],
    ["Borrowings", 500, 600],
    ["No. of Equity Shares", 1000, 1000],
    ["CASH FLOW:"],
    ["Report Date", D1, D2],
    ["Cash from Operating Activity", -5, 6],
    ["PRICE:", 300, 310],
    ["DERIVED:"],
]


def test_screener_export_reads_only_data_sheet():
    tables = parse_workbook(make_xlsx({"Data Sheet": SCREENER, "DCF": [["Item", "Value"], ["Growth", 5]]}), ".xlsx")
    assert set(tables) == {"annual_income", "quarterly_income", "balance_sheet", "cash_flow", "prices"}
    sales = next(r for r in tables["annual_income"].rows if r.id == "sales")
    assert (sales.unit, sales.values) == ("INR Cr", {"2025-03-31": 100.5, "2026-03-31": 120.25})
    assert next(r for r in tables["quarterly_income"].rows if r.id == "sales").values == {"2026-06-30": 30, "2026-09-30": 31}
    shares = next(r for r in tables["balance_sheet"].rows if r.label == "No. of Equity Shares")
    assert shares.unit == "shares"
    assert tables["prices"].rows[0].unit == "INR"
    assert tables["prices"].rows[0].values == {"2025-03-31": 300, "2026-03-31": 310}


def test_blank_cells_are_null():
    tables = parse_workbook(make_xlsx({"Data Sheet": SCREENER}), ".xlsx")
    profit = next(r for r in tables["annual_income"].rows if r.id == "net_profit")
    assert profit.values == {"2025-03-31": 10, "2026-03-31": None}
    assert not any(r.label == "Raw Material Cost" for r in tables["annual_income"].rows)  # nothing in it at all


def test_any_other_workbook_gives_tables():
    sheet = [["Segment results (Rs. in crore)"], [], ["Segment", "FY25", "FY26"], ["Retail", 10, 12], ["Retail", 1, 2], ["Note", "n/a", None]]
    tables = parse_workbook(make_xlsx({"Segments": sheet, "Empty": []}), ".xlsx")
    assert list(tables) == ["segments"]
    assert tables["segments"].unit == "INR Cr"
    assert [(r.id, r.values) for r in tables["segments"].rows] == [
        ("retail", {"FY25": 10, "FY26": 12}),
        ("retail_2", {"FY25": 1, "FY26": 2}),
    ]
    csv = parse_workbook(b"Month,Units\nApr,5\nMay,\n", ".csv")
    assert [(r.id, r.values) for r in csv["table"].rows] == [("apr", {"Units": 5})]


def test_formula_sheet_without_values_is_skipped():
    data = make_xlsx({"Ratios": [["Ratio", "FY26"], ["ROE", "=1/2"]], "Data": [["Item", "FY26"], ["A", 1]]})
    assert list(parse_workbook(data, ".xlsx")) == ["data"]


def test_docx_headings_become_sections():
    sections = parse_docx(make_docx([("Heading 1", "Outlook"), ("Normal", "Demand is firm."), ("Heading 1", "Risks"), ("Normal", "Costs.")]))
    assert [(s.title, s.text) for s in sections] == [("Outlook", "Demand is firm."), ("Risks", "Costs.")]


def test_text_headings_become_sections():
    md = parse_text(b"# Outlook\nDemand is firm.\n## Risks\nCosts.")
    assert [s.title for s in md] == ["Outlook", "Risks"]
    html = parse_text(b"<html><head><script>var x=1</script></head><body><h1>Outlook</h1><p>Demand &amp; price</p></body></html>")
    assert html[0].title == "Outlook" and html[0].text == "Demand & price"


def test_type_comes_from_the_content(tmp_path):
    (tmp_path / "report.txt").write_bytes(make_pdf([(PORTRAIT, lines(50, 60, "Hello", BODY))]))
    assert parse_document(tmp_path / "report.txt").sections[0].title == "Hello"
    (tmp_path / "book.bin").write_bytes(make_xlsx({"Data": [["Item", "FY26"], ["A", 1]]}))
    assert list(parse_document(tmp_path / "book.bin").tables) == ["data"]


def test_unsupported_type_is_named(tmp_path):
    (tmp_path / "old.xls").write_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\0" * 50)
    with pytest.raises(UnsupportedDocument, match="old.xls.*older Office"):
        parse_document(tmp_path / "old.xls")
    (tmp_path / "photo.png").write_bytes(b"\x89PNG\r\n\x1a\n\xff\xfe" + bytes(range(256)))
    with pytest.raises(UnsupportedDocument, match="photo.png"):
        parse_document(tmp_path / "photo.png")
    (tmp_path / "broken.pdf").write_bytes(b"%PDF-1.4 nothing here")
    with pytest.raises(UnsupportedDocument, match="broken.pdf"):
        parse_document(tmp_path / "broken.pdf")


def test_lakh_crore_is_its_own_scale():
    assert parse_text("(₹ in lakh crore)\nLoans 12.5".encode())[0].unit == "INR Lakh Cr"


def test_an_amount_in_prose_does_not_set_the_pages_unit():
    assert parse_text("Fines of ₹2 lakh were paid. Assets 500.".encode())[0].unit is None


def test_chapters_survive_a_page_the_printer_did_not_count():
    contents = ["Index", "Chairman message 2", "Business review 6", "Standalone 9", "Consolidated 12"]
    numbered = lambda n: (PORTRAIT, lines(50, 60, f"Text of page {n}", BODY) + [(300, 820, 9, str(n))])
    pages = [(PORTRAIT, lines(50, 60, *contents))] + [numbered(n) for n in range(1, 8)]
    pages += [(PORTRAIT, lines(50, 60, "Fold-out chart", BODY))] * 2 + [numbered(n) for n in range(8, 15)]
    pages += [(PORTRAIT, lines(50, 60, f"Notice {n}", BODY) + [(300, 820, 9, str(n))]) for n in range(1, 4)]  # its own numbering
    sections = parse_pdf(make_pdf(pages))
    basis = {s.text.split("\n")[0]: s.basis for s in sections}
    assert basis["Text of page 10"] == "standalone"
    assert basis["Text of page 13"] == "consolidated"
    assert basis["Notice 2"] is None


def test_a_chapter_ends_where_the_printed_numbers_end():
    contents = ["Index", "Chairman message 2", "Business review 3", "Standalone 4", "Consolidated 5"]
    pages = [(PORTRAIT, lines(50, 60, "Cover", BODY)), (PORTRAIT, lines(50, 60, *contents))]
    pages += [(PORTRAIT, lines(50, 60, f"Text of page {n}", BODY) + [(300, 820, 9, str(n))]) for n in range(1, 7)]
    pages += [(PORTRAIT, lines(50, 60, "Notice of meeting", BODY))] * 2
    sections = parse_pdf(make_pdf(pages))
    assert sections[-3].basis == "consolidated"
    assert (sections[-1].title, sections[-1].basis) == ("Notice of meeting", None)


def test_running_titles_are_not_used_as_a_section_title():
    pages = [(PORTRAIT, [(50, 60, 14, "Notes")] + lines(50, 90, f"Note {n}: Topic {n}", BODY)) for n in range(1, 6)]
    pages += [(PORTRAIT, lines(50, 60, f"Other {n}", BODY)) for n in range(6)]
    assert parse_pdf(make_pdf(pages))[2].title == "Note 3: Topic 3"


def test_a_header_with_its_page_number_is_dropped():
    sections = parse_pdf(make_pdf([slide(f"Topic {i}", "Fact", header=f"Investor Deck {i + 1}" if i == 2 else "Investor Deck") for i in range(6)]))
    assert sections[2].title == "Topic 2"


def test_one_page_too_heavy_to_read_does_not_lose_the_others(monkeypatch):
    """A page of dense drawing goes over pypdf's limit; the rest of the report is still good."""
    real = pypdf.PageObject.extract_text

    def heavy(page, *args, **kwargs):
        text = real(page, *args, **kwargs)
        if "drawing" in text:
            raise LimitReachedError("Reached maximum number of tokens per stream.")
        return text

    monkeypatch.setattr(pypdf.PageObject, "extract_text", heavy)
    data = make_pdf([(PORTRAIT, lines(50, 60, *["First page words about the business."] * 20)), (PORTRAIT, lines(50, 60, "drawing")), (PORTRAIT, lines(50, 60, *["Third page words about the business."] * 20))])
    assert [s.page for s in parse_pdf(data)] == [1, 3]
