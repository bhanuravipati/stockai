import pytest

from equity_agent.agents.compiler import DISCLAIMER, NotVerified, compile_report, to_markdown
from equity_agent.agents.verifier import Verifier
from equity_agent.schemas.findings import FINDINGS
from equity_agent.schemas.plan import ResearchPlan
from equity_agent.schemas.report import Contradiction, FinalEquityReport, VerificationResult
from equity_agent.tools.calc_tools import CalcLedger
from scripted import ScriptedModel, finishers, findings, grade, plan, writer, written
from test_verifier import NET, cite, claim, metric, world  # noqa: F401

PLAN = ResearchPlan(**plan("ALPHA")[0]["args"])
MARGIN = cite("p2", "p2", "Net Interest Margin")


@pytest.fixture
def report(world):  # noqa: F811
    """report(**scripts) → (the report, the model)."""
    manifest, root, ledger = world

    def go(status="verified", contradictions=(), kept=None, **scripts):
        model = ScriptedModel(scripts=finishers(**scripts))
        kept = kept or {"fundamentals": FINDINGS["fundamentals"](**findings(
            "fundamentals", MARGIN, metrics=[metric(255345.67, "INR Cr", "FY26", NET)],
            claims=[claim("Net interest margin fell to 11.93% in Q2 FY27 from 12.66% in Q2 FY26.", MARGIN)], gaps=["No order book."],
        ))}
        result = VerificationResult(status=status, verified_domains=list(kept), checks=[], contradictions=list(contradictions))
        return compile_report(kept, result, PLAN, manifest, model, Verifier(manifest, root, ledger)), model

    return go


def test_report_refused_when_verification_failed(report):
    with pytest.raises(NotVerified):
        report(status="failed")


def test_claims_carry_the_citations_of_what_they_use(report):
    made, _ = report(writer=writer(written(("Margin fell to 11.93%.", ["C1"]), ("Profit was ₹255,345.67 Cr.", ["M1"]))))
    assert [c.citations[0].section_id for c in made.executive_summary] == ["p2", "netIncome"]
    assert made.metrics[0].value == 255345.67 and made.disclaimer == DISCLAIMER


def test_claim_with_an_unverified_number_is_dropped(report):
    draft = written(("Margin fell to 11.93%.", ["C1"]), ("Margin will reach 14.2%.", ["C1"]), change=["Margin above 13.9%.", "Margin recovers."])
    made, model = report(writer=writer(draft, draft))
    assert [c.text for c in made.executive_summary] == ["Margin fell to 11.93%."]
    assert made.what_would_change == ["Margin recovers."]
    assert "14.2%" in model.seen["writer"][1][-1].text  # the writer was told, and could have corrected it


def test_a_claim_that_names_no_evidence_is_dropped(report):
    made, _ = report(writer=writer(written(("Margin fell.", ["C1"]), ("Trust me.", ["C9"]))))
    assert [c.text for c in made.executive_summary] == ["Margin fell."]


def test_rubric_revision_is_used(report):
    made, model = report(
        writer=writer(written(("Margin fell.", ["C1"])), written(("Margin fell, so lending earns less.", ["C1"]))), grader=grade("Explain margin.", None)
    )
    assert made.executive_summary[0].text == "Margin fell, so lending earns less."
    review = "\n".join(m.text for m in model.seen["grader"][0])
    assert "Margin fell." in review and "No order book." in review  # the reviewer sees the draft and the evidence


def test_a_long_draft_reaches_the_reviewer_whole(report):
    points = [(f"Point {i} " + "word " * 120, ["C1"]) for i in range(20)]
    _, model = report(writer=writer(written(*points)))
    review = "\n".join(m.text for m in model.seen["grader"][0])
    assert "Point 19" in review and "(truncated)" not in review


def test_contradictions_and_gaps_reach_the_report(report):
    clash = Contradiction(between=["macro", "sentiment"], description="Gold is falling but growth is promised.", resolved=False, resolution="Next quarter.")
    made, _ = report(status="partial", contradictions=[clash])
    assert made.contradictions == [clash] and made.verification_status == "partial"
    said = " ".join(made.not_covered)
    assert "ROE" in said and "No order book." in said and "macro" in said
    text = to_markdown(made)
    assert "Gold is falling but growth is promised." in text and "No order book." in text


def test_a_failed_writer_still_gives_a_plain_report(report):
    made, _ = report(writer=lambda messages, turn: "I would rather not.")
    assert made.executive_summary[0].text.startswith("Net interest margin fell") and made.confidence == "low"


def test_a_formula_survives_the_markdown_table(report):
    growth = metric(255345.67, "INR Cr", "FY26", NET, "(5 - 4) / |4| * 100")
    kept = {"fundamentals": FINDINGS["fundamentals"](**findings("fundamentals", MARGIN, metrics=[growth]))}
    assert "(5 - 4) / \\|4\\| * 100" in to_markdown(report(kept=kept)[0])


def test_markdown_lists_every_source(report):
    made, _ = report(writer=writer(written(("Margin fell.", ["C1"]), ("Profit rose.", ["M1"]))))
    text = to_markdown(made)
    assert {s.section_id for s in made.sources} >= {"p2", "netIncome"}  # and what the score rests on
    assert all(s.file_path in text and s.title in text for s in made.sources) and DISCLAIMER in text
    assert FinalEquityReport.from_wire(made.to_wire()) == made


def test_evidence_ids_never_reach_the_reader(report):
    draft = written(("Margin fell.", ["C1"]), ("Treat M1 as reported.", ["M1"]), change=["C1 reverses.", "Margin recovers."])
    made, _ = report(writer=writer(draft, draft))
    assert [c.text for c in made.executive_summary] == ["Margin fell."] and made.what_would_change == ["Margin recovers."]


def test_a_gap_already_explained_by_a_missing_document_is_not_repeated(report, world):  # noqa: F811
    world[0].missing.append("earnings-call transcript")
    try:
        kept = {"fundamentals": FINDINGS["fundamentals"](**findings(
            "fundamentals", MARGIN, metrics=[metric(255345.67, "INR Cr", "FY26", NET)], gaps=["No earnings-call transcript, so no guidance.", "No order book."]))}
        said = report(kept=kept)[0].not_covered
    finally:
        world[0].missing.clear()
    assert sum("transcript" in line for line in said) == 1 and "No order book." in said


def test_evidence_says_where_each_item_is_from(report):
    _, model = report()
    assert "M1. M: 255346 INR Cr, FY26, accounts consolidated (from statements/annual_income.json)" in model.seen["writer"][0][-1].text
    assert "(from Deck, page 2)" in model.seen["writer"][0][-1].text


# ---- the score and what to expect ----

def test_what_to_expect_is_checked_like_any_other_point(report):
    draft = written(("Margin fell.", ["C1"]), expect=[("Pressure on margin is already visible.", ["C1"]), ("Margin will reach 14.2%.", ["C1"])])
    made, _ = report(writer=writer(draft, draft))
    assert [c.text for c in made.expect_next] == ["Pressure on margin is already visible."]
    assert "What to expect next" in to_markdown(made)


def test_the_report_carries_a_score_and_names_what_it_lacks(report):
    made, _ = report()
    assert made.score.overall is None and made.score.band == "not_enough_data" and len(made.score.categories) == 9
    assert "Score" in to_markdown(made) and FinalEquityReport.from_wire(made.to_wire()) == made


def test_the_stance_follows_the_score(report, monkeypatch):
    from equity_agent import scoring
    real = scoring.Scorer.score
    for band, stance in (("be_careful", "bearish"), ("closer_look", "bullish"), ("mixed", "neutral")):
        monkeypatch.setattr(scoring.Scorer, "score", lambda self, verified, band=band: real(self, verified).model_copy(update={"band": band, "overall": 50}))
        made, model = report(writer=writer(written(("Margin fell.", ["C1"]), stance="neutral")))
        assert made.stance == stance
        assert f"stance {stance}" in model.seen["writer"][0][-1].text


def test_a_report_saved_before_the_score_still_loads(report):
    wire = report()[0].to_wire()
    del wire["score"], wire["expectNext"]
    old = FinalEquityReport.from_wire(wire)
    assert old.score is None and old.expect_next == []


def _industry(**over):
    return FINDINGS["industry"](**findings("industry", MARGIN, **over))


def _with(industry, macro_drivers=()):
    base = FINDINGS["fundamentals"](**findings("fundamentals", MARGIN, metrics=[metric(255345.67, "INR Cr", "FY26", NET)]))
    return {"fundamentals": base, "macro": FINDINGS["macro"](**findings("macro", MARGIN, drivers=list(macro_drivers))), "industry": industry}


def test_industry_outlook_is_kept_apart_from_the_economy(report):
    driver = {"name": "Demand", "direction": "tailwind", "transmission": "More loans.", "citations": [MARGIN]}
    made, _ = report(kept=_with(_industry(demand=[claim("Margins fell.", NET)], drivers=[driver], gaps=["Market size."])))
    assert made.industry_outlook.drivers[0].name == "Demand" and made.drivers == []
    assert next(c for c in made.score.categories if c.id == "economy").score > 50  # it still counts there
    assert "Market size." in made.industry_outlook.gaps and "Market size." not in made.not_covered
    assert {(s.file_path, s.section_id) for s in made.sources} >= {(c.file_path, c.section_id) for c in made.industry_outlook.demand[0].citations}


def test_an_outlook_with_nothing_verified_behind_it_is_left_out(report):
    made, _ = report(kept=_with(_industry(claims=[], metrics=[metric(255345.67, "INR Cr", "FY26", NET)])))
    assert made.industry_outlook is None


def test_the_cycle_stage_needs_a_verified_reason(report):
    made, _ = report(kept=_with(_industry(claims=[], competition=[claim("Margins fell.", MARGIN)])))
    assert made.industry_outlook.cycle_stage == "not_clear"
