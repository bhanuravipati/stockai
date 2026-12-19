import json

import pytest

from equity_agent.agents.verifier import not_covered, precheck, verify
from equity_agent.ingestion.docs_folder import DocsFolder
from equity_agent.ingestion.manifest import Manifest
from equity_agent.ingestion.parser import Section
from equity_agent.ingestion.periods import UNNAMED
from equity_agent.ingestion.tables import Table, TableRow
from equity_agent.schemas.findings import Citation, FundamentalFindings
from equity_agent.schemas.report import Contradiction
from equity_agent.tools.calc_tools import CalcLedger, calc_tools
from equity_agent.tools.save_tools import findings_path

SLIDES = [
    Section("p1", "Results", "Profit after tax | Q2 FY27: 29,766 | Q2 FY26: 23,452\nNet worth 4,20,150", 1, "INR Mn", "standalone"),
    Section("p2", "Margins", "Net Interest Margin | Q2 FY27: 11.93 | Q2 FY26: 12.66\nBranches 4,855\nProfit of ₹2,977 Cr this quarter", 2),
    Section("p3", "Alpha Homes", "Stage III | Sep-26: 2.50 | Sep-25: 1.69", 3, "INR Mn", None, "Alpha Homes Limited"),
    Section("p4", "Standalone book", "Standalone Loan AUM grew\nWe expect loan growth of 15% in FY27.", 4),
]


@pytest.fixture
def world(tmp_path):
    folder = DocsFolder(tmp_path / "docs")
    folder.add_text("presentations/q2", "presentation", "Deck", "Q2 FY27", "deck.pdf", SLIDES)

    def table(path, *rows, basis="consolidated"):
        folder.add_table(path, "statement", path, Table(unit="INR Cr", rows=[TableRow(id=i, label=i, unit=u, values=v) for i, u, v in rows]), "yahoo", basis=basis)
    table("statements/annual_income.json", ("netIncome", "INR Cr", {"2025-03-31": 100.0, "2026-03-31": 255345.67}), ("revenue", "INR Cr", {"2026-03-31": 1000000.0}))
    table("statements/quarterly_income.json", ("netIncome", "INR Cr", {"2026-03-31": 30.0}))
    table("statements/annual_balance.json", ("equity", "INR Cr", {"2025-03-31": 1000000.0, "2026-03-31": 1200000.0}))
    table("ratios/key_ratios.json", ("roe", "%", {"latest": 21.9}), ("marginFraction", "x", {"latest": 0.219}), basis=None)
    manifest = Manifest(symbol="ALPHA", company_name="Alpha Industries Limited", exchange="NSE", as_of="2026-12-19", docs=folder.docs, missing=[], rejected=[], conflicts=[])
    return manifest, tmp_path / "docs", CalcLedger()


INCOME, BALANCE = "/docs/statements/annual_income.json", "/docs/statements/annual_balance.json"


def cite(path, section, excerpt=""):
    path = path if path.startswith("/") else f"/docs/presentations/q2/{path}.md"
    return {"file_path": path, "section_id": section, "excerpt": excerpt or "x"}


def metric(value, unit, period, citation, formula="reported", basis="consolidated", **extra):
    return {"name": "M", "value": value, "unit": unit, "period": period, "formula_used": formula, "citation": citation, "basis": basis, **extra}


def claim(text, *citations):
    return {"text": text, "citations": list(citations)}


def files(domain="fundamentals", **content):
    base = {"company": "Alpha", "as_of": "2026-12-19", "stance": "neutral", "confidence": "low"}
    if domain == "sentiment":
        base |= {"tone": "steady", "tone_shift": "unknown"}
    if domain == "industry":
        base |= {"outlook": "positive", "cycle_stage": "expansion"}
    return {findings_path(domain): json.dumps(base | content)}


def run(world, found, critic=lambda findings: []):
    return verify(found, *world, critic)


def failed(world, **content):
    """What is wrong with one thing found by the fundamentals analyst."""
    result, kept = run(world, files(**content))
    return "; ".join(c.detail for c in result.checks if not c.passed and c.domain == "fundamentals"), kept.get("fundamentals")


def test_wrong_schema_removes_the_domain(world):
    result, kept = run(world, {findings_path("macro"): '{"stance": "great"}'})
    assert kept == {} and result.status == "failed"


# ---- citations ----

def test_missing_section_fails(world):
    why, kept = failed(world, claims=[claim("Good.", cite("p99", "p99"))])
    assert "p99" in why and kept is None


def test_invented_excerpt_fails(world):
    assert "not in" in failed(world, claims=[claim("Good.", cite("p4", "p4", "We expect loan growth of 25%"))])[0]


def test_a_true_claim_stays(world):
    why, kept = failed(world, claims=[claim("Management expects 15% loan growth in FY27.", cite("p4", "p4", "We expect loan growth of 15%"))])
    assert why == "" and len(kept.claims) == 1


@pytest.mark.parametrize("excerpt", ["net interest  margin 11.93", "Net Interest Margin | Q2 FY27: 11.93", "Net Interest Margin | Q2 FY26: 12.66; Branches 4,855", "Net Interest Margin … 12.66"])
def test_excerpts_may_skip_columns_of_one_row(world, excerpt):
    assert failed(world, claims=[claim("Margin fell.", cite("p2", "p2", excerpt))])[0] == ""


def test_a_stitched_excerpt_from_two_rows_fails(world):
    assert failed(world, claims=[claim("x", cite("p2", "p2", "Net Interest Margin | 4,855"))])[0]


def test_a_table_row_is_cited_by_its_figures(world):
    assert failed(world, claims=[claim("x", cite(INCOME, "netIncome", "Net profit | INR Cr | 2026-03-31: 2,55,345.67"))])[0] == ""
    assert failed(world, claims=[claim("x", cite(INCOME, "netIncome", "Net profit | 2026-03-31: 255999"))])[0]


# ---- reported figures ----

def reported(world, *args, **kwargs):
    return failed(world, metrics=[metric(*args, **kwargs)])


NET = cite(INCOME, "netIncome", "255345.67")


def test_indian_number_format_matches(world):
    assert reported(world, 420150, "INR Mn", "Q2 FY27", cite("p1", "p1", "4,20,150"), basis="standalone")[0] == ""


@pytest.mark.parametrize("value, fine", [(255345.67, True), (255345.67 * 1.0005, True), (255345.67 * 1.002, False)])
def test_tolerance_is_a_tenth_of_a_percent(world, value, fine):
    assert (reported(world, value, "INR Cr", "FY26", NET)[0] == "") is fine


def test_millions_read_as_crore_fails(world):
    assert "INR Mn" in reported(world, 29766, "INR Cr", "Q2 FY27", cite("p1", "p1", "29,766"), basis="standalone")[0]


def test_millions_converted_to_crore_passes(world):
    assert reported(world, 2976.6, "INR Cr", "Q2 FY27", cite("p1", "p1", "29,766"), basis="standalone")[0] == ""


def test_money_needs_a_unit_on_the_page(world):
    ok = cite("p2", "p2", "₹2,977 Cr")
    assert reported(world, 2977, "INR Cr", "Q2 FY27", ok, basis="not_stated")[0] == ""
    assert "unit" in reported(world, 4855, "INR Cr", "Q2 FY27", cite("p2", "p2", "4,855"), basis="not_stated")[0]


def test_fraction_read_as_percent_fails(world):
    path = "/docs/ratios/key_ratios.json"
    assert reported(world, 21.9, "%", "latest", cite(path, "roe", "21.9"), basis="not_applicable")[0] == ""
    assert reported(world, 21.9, "%", "latest", cite(path, "marginFraction", "0.219"), basis="not_applicable")[0]
    assert reported(world, 0.219, "%", "latest", cite(path, "marginFraction", "0.219"), basis="not_applicable")[0]


def test_the_wrong_column_fails(world):
    margin = cite("p2", "p2", "Net Interest Margin")
    assert reported(world, 11.93, "%", "Q2 FY27", margin, basis="not_stated")[0] == ""
    why = reported(world, 12.66, "%", "Q2 FY27", margin, basis="not_stated")[0]
    assert "Q2 FY26" in why


def test_a_quarter_is_not_a_year(world):
    quarterly = cite("/docs/statements/quarterly_income.json", "netIncome", "30.0")
    assert reported(world, 30, "INR Cr", "Q4 FY26", quarterly)[0] == ""
    assert reported(world, 30, "INR Cr", "FY26", quarterly)[0]


def test_wrong_accounts_fail(world):
    assert "standalone" in reported(world, 29766, "INR Mn", "Q2 FY27", cite("p1", "p1", "29,766"), basis="consolidated")[0]


def test_accounts_the_page_does_not_state_cannot_be_claimed(world):
    assert "not_stated" in reported(world, 11.93, "%", "Q2 FY27", cite("p2", "p2", "11.93"), basis="consolidated")[0]
    assert reported(world, 15, "%", "FY27", cite("p4", "p4", "15%"), basis="standalone")[0] == ""  # the page says so in words


def test_subsidiary_figure_as_parent_fails(world):
    homes = cite("p3", "p3", "2.50")
    assert "Alpha Homes" in reported(world, 2.5, "%", "Sep-26", homes, basis="not_stated")[0]
    assert reported(world, 2.5, "%", "Sep-26", homes, basis="not_stated", entity="Alpha Homes")[0] == ""


# ---- calculated figures ----

def calculate(world, op, **inputs):
    out = {t.name: t for t in calc_tools(world[2])}[f"compute_{op}"].invoke(inputs)
    return json.loads(out)


MARGIN = cite("p2", "p2", "Net Interest Margin")
EQUITY = cite(BALANCE, "equity", "1200000")


def test_formula_not_in_ledger_fails(world):
    assert "compute_" in reported(world, 25.53, "%", "FY26", NET, "255345.67/1000000 * 100")[0]


def test_ratio_inputs_from_two_files_pass(world):
    made = calculate(world, "ratio", numerator=255345.67, denominator=1200000)
    assert reported(world, made["value"], "%", "FY26", NET, made["formula"], input_citations=[EQUITY])[0] == ""
    assert reported(world, made["value"] + 1, "%", "FY26", NET, made["formula"], input_citations=[EQUITY])[0]


def test_calculated_input_chains(world):
    average = calculate(world, "average", values=[1000000, 1200000])
    made = calculate(world, "ratio", numerator=255345.67, denominator=average["value"])
    assert reported(world, made["value"], "%", "FY26", NET, made["formula"])[0] == ""


def test_mixed_basis_ratio_fails(world):
    made = calculate(world, "ratio", numerator=420150, denominator=1200000)
    assert "standalone" in reported(world, made["value"], "%", "FY26", cite("p1", "p1", "4,20,150"), made["formula"], input_citations=[EQUITY])[0]


def test_mixed_units_in_a_ratio_fail(world):
    made = calculate(world, "ratio", numerator=29766, denominator=1200000)
    why = reported(world, made["value"], "%", "Q2 FY27", cite("p1", "p1", "29,766"), made["formula"], basis="standalone", input_citations=[EQUITY])[0]
    assert "INR Mn" in why and "INR Cr" in why


def test_growth_labelled_with_the_wrong_period_fails(world):
    made = calculate(world, "yoy_change", current=29766, previous=23452)
    slide = cite("p1", "p1", "29,766")
    assert reported(world, made["value"], "%", "Q2 FY27", slide, made["formula"], basis="standalone")[0] == ""
    assert reported(world, made["value"], "%", "Q2 FY27 vs Q2 FY26", slide, made["formula"], basis="standalone")[0] == ""
    assert reported(world, made["value"], "%", "Q2 FY26", slide, made["formula"], basis="standalone")[0]


# ---- figures inside claims ----

def stated(world, text, *citations):
    return failed(world, claims=[claim(text, *(citations or [cite("p2", "p2", "Net Interest Margin")]))])[0]


def test_a_claim_with_a_figure_its_sources_lack_fails(world):
    assert "13.5" in stated(world, "Margin was 13.5% in Q2 FY27.")


def test_a_claim_may_round_or_rescale(world):
    assert stated(world, "Margin was about 11.9% and branches 4,855.") == ""
    assert stated(world, "Profit was ₹2,977 crore.", cite("p1", "p1", "29,766")) == ""
    assert stated(world, "Profit was ₹29,766 crore.", cite("p1", "p1", "29,766"))


@pytest.mark.parametrize("text, fine", [
    ("Margins held: Q2 FY27 NIM 12.66% vs Q2 FY26 11.93%.", False),
    ("NIM rose from 11.93% in Q2 FY26 to 12.66% in Q2 FY27.", False),
    ("NIM was 12.66% (Q2 FY27).", False),
    ("NIM fell from 12.66% in Q2 FY26 to 11.93% in Q2 FY27.", True),
    ("Q2 FY27 NIM 11.93% vs Q2 FY26 12.66%.", True),
    ("In Q2 FY27, NIM fell to 11.93% from 12.66%.", True),
])
def test_a_claim_that_swaps_periods_fails(world, text, fine):
    assert (stated(world, text) == "") is fine


def test_a_claim_may_use_a_verified_metric(world):
    made = calculate(world, "yoy_change", current=29766, previous=23452)
    slide = cite("p1", "p1", "29,766")
    growth = metric(made["value"], "%", "Q2 FY27", slide, made["formula"], basis="standalone")
    assert failed(world, claims=[claim("Profit grew 26.9%.", slide)], metrics=[growth])[0] == ""


# ---- the whole run ----

def test_unresolved_contradiction_means_partial(world):
    good = {"claims": [claim("Margin fell.", cite("p2", "p2", "Net Interest Margin"))]}
    everyone = {
        **files(metrics=[metric(255345.67, "INR Cr", "FY26", NET)], **good), **files("macro", **good), **files("industry", **good), **files("sentiment", **good),
    }
    assert run(world, everyone)[0].status == "verified"
    clash = Contradiction(between=["macro", "sentiment"], description="d", resolved=False, resolution="")
    result, _ = run(world, everyone, lambda findings: [clash])
    assert result.status == "partial" and result.contradictions == [clash]


def test_no_verified_fundamentals_means_failed(world):
    good = {"claims": [claim("Margin fell.", cite("p2", "p2", "Net Interest Margin"))]}
    assert run(world, files("macro", **good))[0].status == "failed"
    assert run(world, files(**good))[0].status == "failed"  # claims but no figure


def test_bad_drivers_and_guidance_go_too(world):
    good, bad = cite("p4", "p4", "We expect loan growth of 15%"), cite("p9", "p9", "y")
    driver = {"name": "Rates", "direction": "tailwind", "transmission": "Cheaper funds.", "citations": [good]}
    item = {"statement": "15% growth", "period": "FY27", "speaker": "Deck", "quarter": "Q2 FY27", "citations": [good]}
    _, kept = run(world, {
        **files("macro", drivers=[driver, {**driver, "citations": [bad]}]),
        **files("sentiment", guidance=[item, {**item, "statement": "25% growth"}]),
    })
    assert len(kept["macro"].drivers) == 1 and len(kept["sentiment"].guidance) == 1


def test_precheck_tells_the_analyst_what_to_fix(world):
    content = json.loads(next(iter(files(metrics=[metric(12.66, "%", "Q2 FY27", cite("p2", "p2", "12.66"), basis="not_stated")]).values())))
    assert "Q2 FY26" in precheck(*world)(FundamentalFindings(**content))[0]


def test_unfound_kpi_is_not_covered(world):
    _, kept = run(world, files(metrics=[
        {**metric(255345.67, "INR Cr", "FY26", NET), "name": "Net interest margin (NIM) Q2 FY27"}, {**metric(255345.67, "INR Cr", "FY26", NET), "name": "Return on equity"},
    ]))
    planned = ["NIM", "Net interest margin", "ROE / ROA", "CASA ratio", "Capital adequacy (CRAR / Tier 1)"]
    assert not_covered(planned, kept) == ["CASA ratio", "Capital adequacy (CRAR / Tier 1)"]


def test_the_same_metric_in_other_words_is_covered(world):
    _, kept = run(world, files(metrics=[{**metric(255345.67, "INR Cr", "FY26", NET), "name": n} for n in ("Free cash flow to net income FY26", "Auction recovery as % of collateral", "Price to book (Yahoo)", "Cash returned as % of FCF")]))
    assert not_covered(["Free cash flow against net profit", "Auctions and repossessions", "Price-to-book versus peers", "Cash returned to shareholders", "Credit cost"], kept) == ["Credit cost"]


def test_a_file_path_with_the_section_stuck_on_is_tidied():
    assert Citation(file_path="/docs/a/p1.md#p1", section_id="p1", excerpt="x").file_path == "/docs/a/p1.md"


# ---- found on a real run: good work must not be rejected ----

def test_a_number_in_a_rows_name_is_not_a_figure(tmp_path, world):
    manifest, root, ledger = world
    folder = DocsFolder(tmp_path / "more")
    folder.add_table("macro/market_series.json", "macro", "Markets", Table(unit="%", rows=[TableRow(id="gold_3m", label="Gold: change over 3 months", unit="%", values={"latest": -16.945})]), "yahoo")
    other = (manifest.model_copy(update={"docs": folder.docs}), tmp_path / "more", ledger)
    gold = cite("/docs/macro/market_series.json", "gold_3m", "Gold: change over 3 months | % | latest: -16.945")
    assert failed(other, metrics=[metric(-16.945, "%", "3 months to 2026-12-18", gold, basis="not_applicable")])[0] == ""
    assert failed(other, claims=[claim("Gold fell 16.9% over 3 months.", gold)])[0] == ""


def test_a_label_over_two_lines_can_be_quoted(tmp_path, world):
    manifest, _, ledger = world
    folder = DocsFolder(tmp_path / "more")
    folder.add_text("presentations/q2", "presentation", "Deck", "Q2 FY27", "d.pdf", [Section("p1", "R", "Impairment on Financial\nInstruments | Q2 FY27: 5,149 | Q1 FY27: 510", 1)])
    other = (manifest.model_copy(update={"docs": folder.docs}), tmp_path / "more", ledger)
    assert failed(other, claims=[claim("x", cite("p1", "p1", "Impairment on Financial Instruments 5,149"))])[0] == ""


def test_a_claim_may_use_other_rows_of_a_table_it_cites(world):
    assert stated(world, "Profit was ₹255,345.67 Cr on revenue of ₹1,000,000 Cr.", NET) == ""


def test_stage_three_and_stage_iii_are_the_same(world):
    _, kept = run(world, files(metrics=[{**metric(255345.67, "INR Cr", "FY26", NET), "name": "Stage III % of loan assets"}]))
    assert not_covered(["GNPA and NNPA (Stage 3)"], kept) == []


# ---- whose accounts, said in words ----

def test_a_metric_name_cannot_smuggle_in_the_accounts(world):
    named = metric(11.93, "%", "Q2 FY27", MARGIN, basis="not_stated") | {"name": "Margin (consolidated)"}
    assert "consolidated" in failed(world, metrics=[named])[0]


@pytest.mark.parametrize("text, citations, fine", [
    ("Consolidated margin fell to 11.93%.", ["margin"], False),  # the page does not say
    ("Margin fell to 11.93%.", ["margin"], True),
    ("Consolidated profit was ₹29,766 Mn.", ["profit"], False),  # the page says standalone
    ("Standalone profit was ₹29,766 Mn.", ["profit"], True),
    ("Consolidated profit was ₹255,345.67 Cr. Margin fell to 11.93%.", ["net", "margin"], True),
    ("Margin fell to 11.93%, and standalone profit was ₹29,766 Mn.", ["margin", "profit"], True),
    ("Standalone profit was ₹29,766 Mn and margin 11.93% (consolidated).", ["margin", "profit"], False),
    ("Standalone profit was ₹29,766 Mn against consolidated profit of ₹255,345.67 Cr.", ["profit", "net"], True),
])
def test_a_claim_cannot_guess_the_accounts(world, text, citations, fine):
    from_name = {"margin": MARGIN, "profit": cite("p1", "p1", "29,766"), "net": NET}
    assert (stated(world, text, *(from_name[c] for c in citations)) == "") is fine


def test_a_contradiction_built_on_a_guess_is_dropped(world):
    found = {**files(metrics=[metric(255345.67, "INR Cr", "FY26", NET)], claims=[claim("Margin fell to 11.93%.", MARGIN)]),
             **files("macro", claims=[claim("Margin fell.", MARGIN)])}
    def clash(text):
        return Contradiction(between=["fundamentals", "macro"], description=text, resolved=False, resolution="Next quarter.")
    good = clash("Margin fell to 11.93% but growth is promised.")
    result, _ = run(world, found, lambda kept: [good, clash("Consolidated margin is 11.93%, on another basis."), clash("Margin is 14.2%.")])
    assert result.contradictions == [good]
    assert sum(c.name == "consistency" and not c.passed for c in result.checks) == 2


def test_a_range_of_periods_is_not_one_figures_period(world):
    assert stated(world, "Margin moved from 12.66% to 11.93% (Q2 FY26 to Q2 FY27).") == ""


def test_a_planned_metric_is_found_under_its_abbreviation(world):
    _, kept = run(world, files(metrics=[
        {**metric(255345.67, "INR Cr", "FY26", NET), "name": name} for name in ("ROE FY26 (on year-end equity)", "FCF to net income FY26", "EBIT margin")
    ]))
    planned = ["Return on equity", "Free cash flow against net income", "Operating cash flow", "Return on capital employed"]
    assert not_covered(planned, kept) == ["Operating cash flow", "Return on capital employed"]


def other(world, tmp_path, text, note="", unit=None):
    """The same world with one page, and statements carrying a note."""
    manifest, _, ledger = world
    folder = DocsFolder(tmp_path / "more")
    folder.add_text("presentations/q2", "presentation", "Deck", "Q2 FY27", "d.pdf", [Section("p1", "R", text, 1, unit)])
    folder.add_table("statements/annual_income.json", "statement", "Income", Table(unit="INR Cr", rows=[TableRow(id="revenue", label="Revenue", unit="INR Cr", values={"2025-03-31": 100.0, "2026-03-31": 110.0})]), "yahoo", basis="consolidated", note=note)
    return manifest.model_copy(update={"docs": folder.docs}), tmp_path / "more", ledger


def test_a_chart_value_without_a_name_cannot_be_reported(world, tmp_path):
    there = other(world, tmp_path, f"{UNNAMED} | Mar-26: 51% | Sep-26: 46%\nCapital ratio | Mar-26: 20% | Sep-26: 19%")
    page = cite("p1", "p1", "46%")
    assert "does not say what" in failed(there, metrics=[metric(46, "%", "Sep-26", page, basis="not_stated")])[0]
    assert "does not say what" in failed(there, claims=[claim("The safety margin is 46%.", page)])[0]
    assert failed(there, metrics=[metric(19, "%", "Sep-26", cite("p1", "p1", "19%"), basis="not_stated")])[0] == ""


def test_a_rows_own_unit_wins_over_the_pages(world, tmp_path):
    there = other(world, tmp_path, "Gold Price/gm (₹) | Mar-26: 13,441 | Sep-26: 13,547\nGold held (Tonnes) | Sep-26: 204\nLoans (₹ in Mn) | Sep-26: 500", unit="INR Bn")
    def wrong(value, unit):
        return failed(there, metrics=[metric(value, unit, "Sep-26", cite("p1", "p1", "Sep-26"), basis="not_stated")])[0]
    assert wrong(13547, "INR") == "" and wrong(204, "tonnes") == "" and wrong(500, "INR Mn") == ""
    assert wrong(13547, "INR Bn") and wrong(204, "INR Bn")


def test_growth_in_dollars_is_not_called_rupee_growth(world, tmp_path):
    there = other(world, tmp_path, "x", note="converted from USD at 92.31, today's rate for every period")
    made = calculate(there, "yoy_change", current=110, previous=100)
    growth = metric(made["value"], "%", "FY26", cite(INCOME, "revenue", "110"), made["formula"])
    def wrong(text):
        return failed(there, metrics=[growth], claims=[claim(text, cite(INCOME, "revenue", "110"))])[0]
    assert "USD" in wrong("Revenue growth was 10% in rupee terms.") and "USD" in wrong("Rupee revenue growth of 10% was the best in years.")
    assert wrong("Revenue grew 10% in dollars.") == ""


# ---- slips that code can put right ----

def test_an_uncited_input_is_looked_up_in_the_statements(world):
    made = calculate(world, "ratio", numerator=255345.67, denominator=1200000)
    why, kept = failed(world, metrics=[metric(made["value"], "%", "FY26", NET, made["formula"])])
    assert why == "" and [c.section_id for c in kept.metrics[0].input_citations] == ["equity"]
    guess = calculate(world, "ratio", numerator=255345.67, denominator=1234567)
    assert "1234567" in failed(world, metrics=[metric(guess["value"], "%", "FY26", NET, guess["formula"])])[0]


def test_a_change_between_percentages_is_in_points(world):
    one, two = (calculate(world, "ratio", numerator=255345.67, denominator=d) for d in (1200000, 1000000))
    gap = calculate(world, "difference", a=one["value"], b=two["value"])
    why, kept = failed(world, metrics=[metric(gap["value"], "same as the inputs", "FY26", NET, gap["formula"])])
    assert why == "" and kept.metrics[0].unit == "percentage points"


def test_money_paid_out_may_lose_its_minus_sign(world, tmp_path):
    manifest, _, ledger = world
    folder = DocsFolder(tmp_path / "more")
    rows = [TableRow(id="paid", label="Dividends paid", unit="INR Cr", values={"2026-03-31": -500.0})]
    folder.add_table("statements/annual_cash_flow.json", "statement", "Cash", Table(unit="INR Cr", rows=rows), "yahoo", basis="consolidated")
    there = manifest.model_copy(update={"docs": folder.docs}), tmp_path / "more", ledger
    paid = metric(500, "INR Cr", "FY26", cite("/docs/statements/annual_cash_flow.json", "paid", "-500"))
    assert failed(there, metrics=[paid | {"name": "Dividends paid"}])[0] == ""
    assert "-500" in failed(there, metrics=[paid | {"name": "Net profit"}])[0]


def test_growth_named_after_the_rupee_gets_its_real_currency(world, tmp_path):
    there = other(world, tmp_path, "x", note="converted from USD at 92.31, today's rate for every period")
    made = calculate(there, "yoy_change", current=110, previous=100)
    growth = metric(made["value"], "%", "FY26", cite(INCOME, "revenue", "110"), made["formula"]) | {"name": "Revenue growth (rupee, y/y)"}
    assert failed(there, metrics=[growth])[1].metrics[0].name == "Revenue growth (USD, y/y)"


def test_a_side_note_cannot_use_an_unnamed_chart_value(world, tmp_path):
    """It has no citation, so the same number elsewhere on the page must not vouch for it."""
    there = other(world, tmp_path, f"{UNNAMED} | Mar-26: 51% | Sep-26: 46%\nBank loans | Sep-26: 46%\nCapital ratio | Sep-26: 19%")
    page = cite("p1", "p1", "19%")
    found = files(metrics=[metric(19, "%", "Sep-26", page, basis="not_stated")], claims=[claim("Capital is 19%.", page)], anomalies=["The safety margin fell to 46%.", "Capital is 19%."])
    assert run(there, found)[1]["fundamentals"].anomalies == ["Capital is 19%."]


def test_industry_topics_are_checked_like_any_claim(world):
    good, bad = cite("p4", "p4", "We expect loan growth of 15%"), cite("p9", "p9", "y")
    topics = ("demand", "regulation", "competition", "peer_trends")
    content = {t: [claim("Loan growth of 15% is expected.", good), claim("Loan growth of 25% is expected.", good), claim("No such page.", bad)] for t in topics}
    result, kept = run(world, files("industry", **content))
    assert all([c.text for c in getattr(kept["industry"], t)] == ["Loan growth of 15% is expected."] for t in topics)
    assert sum(not c.passed for c in result.checks if c.domain == "industry") == 8
