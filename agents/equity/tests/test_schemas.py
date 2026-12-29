import json

import pytest
from pydantic import ValidationError

from equity_agent.schemas.findings import FINDINGS, Citation, Claim, FundamentalFindings, SubAgentPointer
from equity_agent.schemas.plan import ResearchPlan, SectorClassification
from equity_agent.schemas.report import FinalEquityReport

CITE = {"file_path": "/docs/statements/annual_income.json", "section_id": "netIncome", "excerpt": "100"}
CLASS = {"sector": "Technology", "industry": "IT Services", "company_type": "general", "family": "it-services", "reason": "r"}


def test_pointer_rejects_six_bullets():
    base = dict(domain="macro", output_path="/workspace/findings/macro.json", key_metrics={}, confidence="low")
    SubAgentPointer(executive_summary=["a"] * 5, **base)
    with pytest.raises(ValidationError):
        SubAgentPointer(executive_summary=["a"] * 6, **base)


def test_claim_needs_a_citation():
    with pytest.raises(ValidationError):
        Claim(text="x", citations=[])


def test_plan_needs_questions_for_every_domain():
    base = dict(symbol="ABC", classification=SectorClassification(**CLASS), metrics=["ROE"], peers=[])
    ResearchPlan(**base, questions={d: ["q"] for d in FINDINGS})
    with pytest.raises(ValidationError, match="sentiment"):
        ResearchPlan(**base, questions={"fundamentals": ["q"], "macro": ["q"]})


def test_unknown_field_is_rejected():
    with pytest.raises(ValidationError):
        Citation(**CITE, page=3)
    with pytest.raises(ValidationError):
        FundamentalFindings(domain="macro", company="A", as_of="2026-12-19", stance="neutral", confidence="low")


def test_report_is_camel_case_on_the_wire():
    claim = {"text": "t", "citations": [CITE]}
    report = FinalEquityReport(
        stance="neutral", confidence="low", executive_summary=[claim], thesis_for=[claim], thesis_against=[claim],
        what_would_change=["x"], symbol="ABC", company_name="ABC Ltd", exchange="NSE", as_of="2026-12-19",
        classification=CLASS, metrics=[], drivers=[], guidance=[], contradictions=[], not_covered=["m"], sources=[],
        verification_status="partial", disclaimer="d", model="m", usage={},
    )
    wire = report.to_wire()
    assert wire["executiveSummary"][0]["citations"][0]["filePath"] == CITE["file_path"]
    assert wire["classification"]["companyType"] == "general"
    assert "not_covered" not in wire
    assert FinalEquityReport.from_wire(wire) == report


def test_a_plan_saved_before_the_industry_analyst_still_opens():
    plan = ResearchPlan(symbol="ABC", classification=SectorClassification(**CLASS), metrics=["ROE"], peers=[], questions={d: ["q"] for d in FINDINGS})
    old = plan.model_dump()
    del old["questions"]["industry"]
    assert ResearchPlan.saved(json.dumps(old)).questions["macro"] == ["q"]
    with pytest.raises(ValidationError, match="industry"):
        ResearchPlan(**old)
