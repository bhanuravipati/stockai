"""Verification results and the final report. The report is camelCase on the wire; workspace files stay snake_case."""
import re
from typing import Any, Literal

from pydantic import Field
from pydantic.alias_generators import to_camel

from .base import Strict
from .findings import Claim, Confidence, CycleStage, Domain, GuidanceItem, MacroDriver, MetricRecord, Outlook
from .plan import SectorClassification
from .score import ResearchScore


class Check(Strict):
    name: Literal["schema", "citation", "math", "consistency"]
    domain: Domain
    target: str
    passed: bool
    detail: str


class Contradiction(Strict):
    between: list[Domain]
    description: str
    resolved: bool
    resolution: str


class VerificationResult(Strict):
    status: Literal["verified", "partial", "failed"]
    verified_domains: list[Domain]
    checks: list[Check]
    contradictions: list[Contradiction]
    rubric: list[dict[str, Any]] = Field(default_factory=list)


class ReportDraft(Strict):
    stance: Literal["bullish", "neutral", "bearish"]
    confidence: Confidence
    executive_summary: list[Claim]
    thesis_for: list[Claim]
    thesis_against: list[Claim]
    what_would_change: list[str]
    expect_next: list[Claim] = Field(default_factory=list)


class IndustryOutlook(Strict):
    """Where the company's industry stands. Shown beside the score; only its drivers count in it, under Economy."""

    industry: str
    outlook: Outlook
    cycle_stage: CycleStage
    summary: list[Claim]
    demand: list[Claim]
    regulation: list[Claim]
    competition: list[Claim]
    peer_trends: list[Claim]
    drivers: list[MacroDriver]
    gaps: list[str]


class ReportSource(Strict):
    file_path: str
    section_id: str
    title: str
    url: str | None = None
    period: str | None = None


def _rename(value: Any, rename) -> Any:
    if isinstance(value, dict):
        return {rename(k): _rename(v, rename) for k, v in value.items()}
    if isinstance(value, list):
        return [_rename(v, rename) for v in value]
    return value


def _to_snake(name: str) -> str:
    return re.sub(r"(?<=[a-z0-9])([A-Z])", lambda m: "_" + m.group(1).lower(), name)


class FinalEquityReport(ReportDraft):
    symbol: str
    company_name: str
    exchange: str
    as_of: str
    classification: SectorClassification
    metrics: list[MetricRecord]
    drivers: list[MacroDriver]
    guidance: list[GuidanceItem]
    contradictions: list[Contradiction]
    not_covered: list[str]
    sources: list[ReportSource]
    verification_status: Literal["verified", "partial"]
    disclaimer: str
    model: str
    usage: dict[str, float]
    industry_outlook: IndustryOutlook | None = None  # None in older reports, and when nothing about the industry was verified
    score: ResearchScore | None = None  # None in reports saved before there was one

    def to_wire(self) -> dict[str, Any]:
        return _rename(self.model_dump(mode="json"), to_camel)

    @classmethod
    def from_wire(cls, wire: dict[str, Any]) -> "FinalEquityReport":
        return cls.model_validate(_rename(wire, _to_snake))
