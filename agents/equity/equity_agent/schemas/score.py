"""The research score: one number out of 100, and everything it was made from."""
from typing import Literal

from pydantic import Field

from .base import Strict
from .findings import Citation

CategoryId = Literal["valuation", "fundamentals", "growth", "resilience", "management", "shareholding", "products", "economy", "analysts"]


class Rating(Strict):
    """The AI's reading of something no figure measures, from verified evidence."""

    rating: int = Field(ge=1, le=5)
    reason: str
    citations: list[Citation] = Field(min_length=1)


class Signal(Strict):
    label: str
    value: str
    compared_with: str = ""
    points: int = Field(ge=0, le=100)
    by: Literal["rule", "ai"] = "rule"
    citations: list[Citation] = Field(min_length=1)


class Category(Strict):
    id: CategoryId
    label: str
    weight: int
    score: int | None = Field(default=None, ge=0, le=100)
    signals: list[Signal] = Field(default_factory=list)
    missing: list[str] = Field(default_factory=list)


class ScoreWarning(Strict):
    text: str
    cap: int = Field(description="The total cannot be higher than this while the warning stands")
    citations: list[Citation] = Field(min_length=1)


class ResearchScore(Strict):
    overall: int | None = Field(default=None, ge=0, le=100)
    band: Literal["closer_look", "mixed", "be_careful", "not_enough_data"]
    evidence: Literal["strong", "partial", "thin"]
    coverage: int = Field(description="How much of the 100 weight could be scored")
    categories: list[Category]
    warnings: list[ScoreWarning] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)
