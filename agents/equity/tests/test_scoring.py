import pytest

from equity_agent.ingestion.docs_folder import DocsFolder
from equity_agent.ingestion.manifest import Manifest
from equity_agent.ingestion.parser import Section
from equity_agent.ingestion.tables import Table, TableRow
from equity_agent.schemas.findings import MacroDriver
from equity_agent.scoring import outside_drivers
from equity_agent.schemas.score import Rating
from equity_agent.scoring import WEIGHTS, Scorer
from conftest import COMPANIES

CITE = {"file_path": "/docs/ratios/key_ratios.json", "section_id": "roe", "excerpt": "latest: 20"}
YEARS = ("2023-03-31", "2024-03-31", "2025-03-31", "2026-03-31")
QUARTERS = ("2025-09-30", "2025-12-31", "2026-06-30", "2026-09-30")
GOOD = {
    "statements/annual_income": {"revenue": (1000, 1150, 1320, 1520), "netIncome": (100, 120, 144, 173), "normalizedIncome": (100, 120, 144, 173), "ebit": (150, 180, 210, 250), "interestExpense": (10, 10, 10, 10)},
    "statements/quarterly_income": {"revenue": (380, 390, 420, 440), "netIncome": (43, 44, 48, 52), "normalizedIncome": (43, 44, 48, 52)},
    "statements/annual_balance": {"stockholdersEquity": (500, 600, 700, 830), "totalDebt": (80, 80, 70, 60)},
    "statements/annual_cash_flow": {"operatingCashFlow": (110, 130, 160, 190), "freeCashFlow": (80, 95, 115, 140)},
    "ratios/key_ratios": {"peRatio": 12.0, "priceToBook": 2.5, "roe": 21.0, "debtToEquity": 0.07, "targetMeanPrice": 130.0, "recommendationMean": 1.8, "analystCount": 14},
    "ratios/company_profile": {"price": 100.0, "marketCap": 2076.0},
    "ownership/ownership": {"insidersPercentHeld": 55.0, "institutionsPercentHeld": 30.0},
    "peers/peer_comparison": {"ALPHA.peRatio": 12.0, "BETA.peRatio": 24.0, "GAMMA.peRatio": 20.0, "DELTA.peRatio": 22.0},
}
KIND = {"statements": "statement", "ratios": "ratios", "ownership": "ownership", "peers": "peers"}


@pytest.fixture
def scorer(tmp_path_factory):
    """scorer({"ratios/key_ratios": {"peRatio": 5}}, slides=[...]) → a Scorer for an imaginary company. A value of None removes the row."""

    def make(changes=None, slides=(), company_type="general", ratings=None, drivers=(), drop=()):
        root = tmp_path_factory.mktemp("alpha") / "docs"
        folder = DocsFolder(root)
        for path, rows in GOOD.items():
            if path in drop:
                continue
            rows = {k: v for k, v in {**rows, **(changes or {}).get(path, {})}.items() if v is not None}
            ends = QUARTERS if "quarterly" in path else YEARS
            made = [TableRow(id=i, label=i, unit="x", values=dict(zip(ends, v)) if isinstance(v, tuple) else {"latest": v}) for i, v in rows.items()]
            folder.add_table(f"{path}.json", KIND[path.split("/")[0]], path, Table(unit="x", rows=made), "https://finance.yahoo.com/")
        if slides:
            folder.add_text("presentations/q2", "presentation", "Deck", "Q2 FY27", "deck.pdf", list(slides))
        manifest = Manifest(symbol="ALPHA", company_name="Alpha", exchange="NSE", as_of="2026-12-19", docs=folder.docs, missing=[], rejected=[], conflicts=[])
        return Scorer(manifest, root, company_type, [], list(drivers), ratings or {})

    return make


def category(score, name):
    return next(c for c in score.categories if c.id == name)


def signal(score, name, label):
    return next((s for s in category(score, name).signals if label in s.label), None)


def test_the_users_weights():
    assert WEIGHTS == {"valuation": 25, "fundamentals": 20, "growth": 15, "resilience": 10, "management": 10, "shareholding": 5, "products": 5, "economy": 5, "analysts": 5}


def test_a_strong_cheap_company_scores_well_and_the_same_each_time(scorer):
    first, second = scorer().score(True), scorer().score(True)
    assert first == second and first.overall >= 65 and first.band == "closer_look" and first.warnings == []


def test_undervalued_matters_most(scorer):
    cheap, dear = scorer().score(True), scorer({"ratios/key_ratios": {"peRatio": 60.0}, "ratios/company_profile": {"marketCap": 10380.0}}).score(True)
    assert cheap.overall - dear.overall >= 20


def test_a_category_without_data_is_not_scored_and_the_rest_scale_up(scorer):
    score = scorer(drop=("ownership/ownership",)).score(True)
    assert category(score, "shareholding").score is None and category(score, "shareholding").missing
    assert category(score, "management").score is None and score.coverage == 75
    scored = [c for c in score.categories if c.score is not None]
    assert score.overall == round(sum(c.score * c.weight for c in scored) / sum(c.weight for c in scored))


def test_too_little_data_gives_no_total(scorer):
    score = scorer(drop=("statements/annual_income", "statements/quarterly_income", "ratios/key_ratios")).score(True)
    assert score.overall is None and score.band == "not_enough_data"


def test_a_loss_is_not_cheap(scorer):
    loss = {"statements/annual_income": {"netIncome": (-10, -20, -30, -40), "normalizedIncome": (-10, -20, -30, -40)}, "ratios/key_ratios": {"peRatio": None}}
    score = scorer(loss).score(True)
    assert signal(score, "valuation", "Price to earnings").points == 0
    assert score.overall <= 45 and any("loss" in w.text for w in score.warnings)


def test_a_one_off_profit_does_not_make_a_share_cheap(scorer):
    one_off = {"statements/annual_income": {"netIncome": (100, 120, 144, 900), "normalizedIncome": (100, 120, 144, 150)}, "ratios/key_ratios": {"peRatio": 2.3}}
    pe = signal(scorer(one_off).score(True), "valuation", "Price to earnings against")
    assert pe.value == "13.8" and pe.points < 90  # 2,076 ÷ 150, not Yahoo's 2.3


def test_cheap_for_a_reason(scorer):
    weak = {
        "ratios/key_ratios": {"peRatio": 4.0, "roe": 3.0}, "statements/annual_income": {"netIncome": (200, 150, 110, 80), "normalizedIncome": (200, 150, 110, 80)},
        "statements/quarterly_income": {"netIncome": (43, 30, 20, 10), "normalizedIncome": (43, 30, 20, 10)}, "statements/annual_cash_flow": {"operatingCashFlow": (110, 90, 60, 20)},
    }
    score = scorer(weak).score(True)
    assert category(score, "valuation").score == 50 and any("cheap for a reason" in n.lower() for n in score.notes)


def test_negative_net_worth_caps_the_total(scorer):
    score = scorer({"statements/annual_balance": {"stockholdersEquity": (50, 20, -10, -60)}}).score(True)
    assert score.overall <= 35 and score.band == "be_careful"


LOANS = Section("p9", "Loan assets", "\n".join([
    "Stage II Loan Assets | Sep-26: 234,667 | Jun-26: 18,764 | Mar-26: 10,624 | Sep-25: 5,340",
    "% Stage III Assets on Loan Assets | Sep-26: 3.87 | Jun-26: 2.28 | Mar-26: 2.35 | Sep-25: 2.25",
    "% Net Stage III Assets on Loan Assets | Sep-26: 3.41 | Jun-26: 1.99 | Mar-26: 2.04 | Sep-25: 1.86",
    "Capital Adequacy Ratio (%) | Q2 FY27: 21 | Q2 FY26: 25",
]), 9, "INR Mn")
SMALL = Section("p10", "Alpha Homes", "% Stage III Assets on Gross Loan Assets | Sep-26: 9.50 | Sep-25: 1.69", 10, "INR Mn", None, "Alpha Homes Limited")


def test_rising_bad_loans_are_read_from_the_documents_and_cap_the_total(scorer):
    score = scorer(slides=[SMALL, LOANS], company_type="lender").score(True)
    bad = signal(score, "resilience", "Bad loans")
    assert bad.value == "3.87%" and "2.25%" in bad.compared_with and bad.citations[0].section_id == "p9"
    texts = " ".join(w.text for w in score.warnings)
    assert "3.87%" in texts and "234,667" in texts and "9.5" not in texts and score.overall <= 60


def test_steady_loans_raise_no_warning(scorer):
    steady = Section("p1", "Loans", "Gross NPA (%) | Sep-26: 1.30 | Jun-26: 1.35 | Sep-25: 1.40\nStage 2 loans | Sep-26: 900 | Jun-26: 880", 1, "INR Cr")
    score = scorer(slides=[steady], company_type="lender").score(True)
    assert score.warnings == [] and signal(score, "resilience", "Bad loans").points >= 70


def test_a_lender_is_not_judged_on_debt_or_cash_flow(scorer):
    score = scorer({"ratios/key_ratios": {"debtToEquity": 6.0}}, company_type="lender", slides=[LOANS]).score(True)
    labels = " ".join(s.label for c in score.categories for s in c.signals)
    assert "Debt" not in labels and "ash" not in labels and "Price to book" in labels


def test_a_lender_without_bad_loan_figures_has_no_resilience_score(scorer):
    resilience = category(scorer(company_type="lender").score(True), "resilience")
    assert resilience.score is None and any("bad loans" in m for m in resilience.missing)


def test_an_insurer_is_judged_on_its_solvency(scorer):
    solvent = Section("p1", "Capital", "Solvency Ratio | Sep-26: 2.10 | Sep-25: 1.95", 1)
    assert signal(scorer(slides=[solvent], company_type="insurer").score(True), "resilience", "Solvency").value == "2.1"
    assert category(scorer(company_type="insurer").score(True), "resilience").score is None


def test_a_smaller_loss_is_not_a_good_margin(scorer):
    score = scorer({"statements/quarterly_income": {"netIncome": (-90, -80, -60, -40), "normalizedIncome": (-90, -80, -60, -40)}}).score(True)
    assert signal(score, "fundamentals", "Profit margin").points == 0


def test_a_freak_quarter_is_not_growth(scorer):
    score = scorer({"ratios/key_ratios": {"earningsGrowth": 758.0}}, drop=("statements/quarterly_income",)).score(True)
    assert signal(score, "growth", "Profit, latest") is None and any("profit, latest quarter" in m for m in category(score, "growth").missing)


def test_two_companies_are_too_few_to_call_a_price_typical(scorer):
    score = scorer({"peers/peer_comparison": {"GAMMA.peRatio": None}}).score(True)
    assert signal(score, "valuation", "similar companies") is None


def test_loan_figures_say_their_date(scorer):
    assert "Sep-26" in signal(scorer(slides=[LOANS], company_type="lender").score(True), "resilience", "Bad loans").compared_with


def test_chart_values_nobody_named_are_not_read(scorer):
    odd = Section("p1", "Loans", "Stage III loans %\nSep-26 Sep-25\n9.9 1.0", 1)
    assert signal(scorer(slides=[odd], company_type="lender").score(True), "resilience", "Bad loans") is None


def test_foreign_investors_come_from_the_documents(scorer):
    holding = Section("p4", "Shareholding", "Promoters | Sep-26: 55.0 | Jun-26: 55.0\nForeign Portfolio Investors (%) | Sep-26: 14.2 | Jun-26: 12.1", 4)
    fii = signal(scorer(slides=[holding]).score(True), "shareholding", "Foreign")
    assert fii.value == "14.2%" and "12.1%" in fii.compared_with and fii.points > 60
    none = category(scorer().score(True), "shareholding")
    assert any("foreign" in m.lower() for m in none.missing)


def test_a_company_without_a_promoter_is_not_marked_down_for_it(scorer):
    score = scorer({"ownership/ownership": {"insidersPercentHeld": 0.3, "institutionsPercentHeld": 59.0}}).score(True)
    assert signal(score, "shareholding", "Promoter") is None and category(score, "shareholding").score >= 60


def test_economy_follows_the_verified_drivers(scorer):
    def driver(way):
        return MacroDriver(name=way, direction=way, transmission="t", citations=[CITE])
    assert category(scorer(drivers=[driver("tailwind")] * 3).score(True), "economy").score > 80
    assert category(scorer(drivers=[driver("headwind")] * 2).score(True), "economy").score < 20
    assert category(scorer().score(True), "economy").score is None


def test_ratings_fill_their_categories(scorer):
    def rating(n):
        return Rating(rating=n, reason="It met its target.", citations=[CITE])
    score = scorer(ratings={"management": rating(5), "products": rating(1), "outlook": rating(3)}).score(True)
    assert category(score, "management").score == 100 and category(score, "products").score == 0
    assert signal(score, "growth", "Order book").points == 50 and score.coverage == 95


def test_evidence_is_weaker_when_findings_failed_checks(scorer):
    full = {"ratings": {k: Rating(rating=4, reason="r", citations=[CITE]) for k in ("management", "products", "outlook")}}
    assert scorer(**full).score(True).evidence == "strong" and scorer(**full).score(False).evidence == "partial"


def test_every_signal_names_its_source(scorer):
    score = scorer(slides=[LOANS], company_type="lender").score(True)
    assert all(s.citations for c in score.categories for s in c.signals)


@pytest.mark.parametrize("symbol", COMPANIES)
@pytest.mark.parametrize("company_type", ["general", "lender", "insurer"])
def test_every_recorded_company_can_be_scored(ingested, symbol, company_type):
    got = ingested(symbol)
    score = Scorer(got.manifest, got.docs, company_type, [], [], {}).score(True)
    assert [c.id for c in score.categories] == list(WEIGHTS) and (score.overall is None or 0 <= score.overall <= 100)
    assert all(got.manifest.has(c) for cat in score.categories for s in cat.signals for c in s.citations)
    assert all(cat.signals or cat.missing for cat in score.categories)


def _driver(name, way, section):
    return MacroDriver(name=name, direction=way, transmission="t", citations=[{"file_path": "/docs/macro/a.json", "section_id": section, "excerpt": "x"}])


def test_a_driver_both_analysts_name_counts_once():
    macro = [_driver("Gold prices", "tailwind", "gold"), _driver("Interest rates", "headwind", "bond")]
    industry = [
        _driver("Gold price", "tailwind", "other"),  # the same name
        _driver("Cost of funds", "headwind", "bond"),  # the same evidence pointing the same way
        _driver("New lending rules", "headwind", "rules"),
    ]
    assert [d.name for d in outside_drivers(macro, industry)] == ["Gold prices", "Interest rates", "New lending rules"]
    assert outside_drivers([], industry) == industry
