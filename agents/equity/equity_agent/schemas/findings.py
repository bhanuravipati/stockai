"""What a specialist hands over: full findings to the workspace, a short pointer to the orchestrator."""
from typing import Literal

from pydantic import Field, field_validator

from .base import Strict

Domain = Literal["fundamentals", "macro", "industry", "sentiment"]
DOMAINS: tuple[Domain, ...] = ("fundamentals", "macro", "industry", "sentiment")
INDUSTRY_TOPICS = ("demand", "regulation", "competition", "peer_trends")
CLAIM_FIELDS = ("claims", "qa_pushback", *INDUSTRY_TOPICS)  # every field that holds a list of claims
Confidence = Literal["high", "medium", "low"]
Basis = Literal["consolidated", "standalone", "not_stated", "not_applicable"]

REPORTED = "reported"


class Citation(Strict):
    file_path: str = Field(description="Path inside /docs, e.g. /docs/statements/annual_income.json")
    section_id: str = Field(description="Section id or table row id, exactly as the tool gave it")
    excerpt: str = Field(description="Short verbatim quote or figure supporting the claim")

    @field_validator("file_path")
    @classmethod
    def path_only(cls, value: str) -> str:
        return value.split("#", 1)[0]  # models sometimes add the section, as in p1.md#p1


class Claim(Strict):
    text: str
    citations: list[Citation] = Field(min_length=1)


class MetricRecord(Strict):
    name: str
    value: float
    unit: str = Field(description="'INR Cr', 'INR Mn', 'INR', '%', 'x', or the unit the source uses")
    period: str = Field(description="e.g. FY26, Q2 FY27 or a date")
    formula_used: str = Field(
        description="'reported' for a figure read from a source; otherwise the exact formula a compute_ tool returned"
    )
    citation: Citation
    input_citations: list[Citation] = Field(
        default_factory=list, description="For a calculated metric: where the other inputs were read"
    )
    basis: Basis = Field(description="Whose accounts, as the source says: consolidated, standalone, not_stated when the page does not say, or not_applicable when the figure is not from accounts")
    entity: str | None = Field(default=None, description="Only when the figure belongs to a subsidiary: its name")


class SubAgentPointer(Strict):
    domain: Domain
    output_path: str = Field(description="Workspace path where the full JSON was written")
    executive_summary: list[str] = Field(max_length=5, description="Max 5 concise bullet points")
    key_metrics: dict[str, str]
    anomaly_flags: list[str] = Field(
        default_factory=list, description="Specific contradictions or red flags requiring cross-agent follow-up"
    )
    confidence: Confidence


class Findings(Strict):
    domain: Domain
    company: str
    as_of: str
    stance: Literal["positive", "neutral", "negative"]
    claims: list[Claim] = Field(default_factory=list)
    metrics: list[MetricRecord] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list, description="What these conclusions rest on")
    anomalies: list[str] = Field(default_factory=list, description="Sudden changes or figures that do not fit")
    gaps: list[str] = Field(default_factory=list, description="What was looked for and not found")
    confidence: Confidence


class FundamentalFindings(Findings):
    domain: Literal["fundamentals"] = "fundamentals"


class MacroDriver(Strict):
    name: str
    direction: Literal["tailwind", "neutral", "headwind"]
    transmission: str = Field(description="How it reaches this company's revenue, costs or valuation")
    citations: list[Citation] = Field(min_length=1)


class MacroFindings(Findings):
    domain: Literal["macro"] = "macro"
    drivers: list[MacroDriver] = Field(default_factory=list)


Outlook = Literal["positive", "neutral", "negative", "not_clear"]
CycleStage = Literal["recovery", "expansion", "peak", "slowdown", "not_clear"]


class IndustryFindings(Findings):
    """`claims` holds the summary: where the industry stands, and why."""

    domain: Literal["industry"] = "industry"
    outlook: Outlook = Field(description="For the industry, not for this company")
    cycle_stage: CycleStage = Field(description="not_clear unless a claim in claims or demand shows it")
    demand: list[Claim] = Field(default_factory=list)
    regulation: list[Claim] = Field(default_factory=list)
    competition: list[Claim] = Field(default_factory=list)
    peer_trends: list[Claim] = Field(default_factory=list)
    drivers: list[MacroDriver] = Field(default_factory=list, description="Industry forces, and how each reaches this company")


class GuidanceItem(Strict):
    statement: str
    period: str = Field(description="The period the guidance is about")
    speaker: str = Field(description="Who said it, or the document when no person is named")
    quarter: str = Field(description="When it was said, e.g. Q2 FY27")
    citations: list[Citation] = Field(min_length=1)


class SentimentFindings(Findings):
    domain: Literal["sentiment"] = "sentiment"
    tone: Literal["confident", "steady", "cautious"]
    tone_shift: Literal["up", "same", "down", "unknown"]
    guidance: list[GuidanceItem] = Field(default_factory=list)
    qa_pushback: list[Claim] = Field(default_factory=list, description="Only from an earnings-call transcript")


FINDINGS: dict[str, type[Findings]] = {
    "fundamentals": FundamentalFindings,
    "macro": MacroFindings,
    "industry": IndustryFindings,
    "sentiment": SentimentFindings,
}
