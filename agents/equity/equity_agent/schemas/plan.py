"""The orchestrator's typed research plan."""
from typing import Literal

from pydantic import Field, ValidationInfo, field_validator

from .base import Strict
from .findings import DOMAINS, Domain


class SectorClassification(Strict):
    sector: str
    industry: str
    company_type: Literal["lender", "insurer", "general"]
    family: str = Field(description="The sector reference used, or 'other'")
    reason: str


class ResearchPlan(Strict):
    symbol: str
    classification: SectorClassification
    metrics: list[str] = Field(min_length=1, description="The metrics that matter for this company")
    peers: list[str] = Field(description="Symbols returned by get_sector_peers; empty if it returned none")
    questions: dict[Domain, list[str]] = Field(description="Targeted questions for each specialist")

    @field_validator("questions")
    @classmethod
    def every_domain(cls, value: dict[Domain, list[str]], info: ValidationInfo) -> dict[Domain, list[str]]:
        missing = [d for d in DOMAINS if not value.get(d)]
        if missing and not (info.context or {}).get("saved"):
            raise ValueError(f"questions are missing for: {', '.join(missing)}")
        return value

    @classmethod
    def saved(cls, text: str) -> "ResearchPlan":
        """A plan from a run's folder. It may be older than one of today's specialists."""
        return cls.model_validate_json(text, context={"saved": True})
