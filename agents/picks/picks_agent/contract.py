"""The JSON shared with lib/picks/types.ts (camelCase on the wire). Spec section 12."""
import re
from typing import Literal

from pydantic import Field, field_validator, model_validator
from sentiment_agent.contract import Wire

Domain = Literal["business", "growth", "news", "impact", "crowd"]
# The same rule as isSymbol in lib/portfolio/symbols.ts. Both become folder names.
SYMBOL = re.compile(r"[A-Z0-9][A-Z0-9&_.-]{0,29}")
RUN_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}")


class Question(Wire):
    id: str
    domain: Domain
    text: str


class Evidence(Wire):
    id: str
    text: str


class Headline(Wire):
    title: str
    url: str
    date: str


class CashYear(Wire):
    """Rs crore."""

    year: str
    cash: float | None
    profit: float | None


class Valuation(Wire):
    """Worked out by lib/picks/valuation.ts, in the words the page uses."""

    label: Literal["underpriced", "fair", "overpriced", "disagree", "unknown"]
    fair: float | None
    price: float
    summary: str
    views: list[Evidence]
    assumes: str | None


class CompanyInput(Wire):
    symbol: str
    exchange: Literal["NSE", "BSE"]
    name: str
    sector: str | None
    industry: str | None
    evidence: list[Evidence]
    headlines: list[Headline]
    cash_years: list[CashYear] = Field(default_factory=list)
    valuation: Valuation | None = None

    @field_validator("symbol")
    @classmethod
    def safe_symbol(cls, value: str) -> str:
        if not SYMBOL.fullmatch(value) or ".." in value:
            raise ValueError(f"not a symbol: {value!r}")
        return value


class RunInput(Wire):
    run_id: str
    today: str
    previous_run_id: str | None
    instructions: str = Field(max_length=500)
    questions: list[Question]
    companies: list[CompanyInput] = Field(min_length=1, max_length=10)

    @field_validator("run_id", "previous_run_id")
    @classmethod
    def safe_run_id(cls, value: str | None) -> str | None:
        if value is not None and not RUN_ID.fullmatch(value):
            raise ValueError(f"not a run id: {value!r}")
        return value

    @model_validator(mode="after")
    def once_each(self):
        if len({c.symbol for c in self.companies}) != len(self.companies):
            raise ValueError("a company is listed twice")
        return self


class Answer(Wire):
    question_id: str
    score: Literal[-2, -1, 0, 1, 2] | None
    reason: str
    source_ids: list[str]


class Objection(Wire):
    id: str
    severity: Literal[1, 2, 3]
    question_id: str | None
    text: str
    source_ids: list[str]


class RedFlag(Wire):
    type: Literal["auditor", "fraud_action", "default_or_downgrade", "promoter_pledge"]
    detail: str
    source_ids: list[str]
    stage: Literal["alleged", "found"] | None = None


class Point(Wire):
    title: str
    text: str
    based_on: list[str]


class Story(Wire):
    headline: Point | None
    why_it_could_work: Point | None
    case_against: Point | None
    future_growth: Point | None
    strengths: list[Point]
    weaknesses: list[Point]
    opportunities: list[Point]
    threats: list[Point]
    would_change: list[Point]


class Document(Wire):
    kind: str
    title: str
    period: str | None
    status: Literal["used", "wrong_company", "wrong_period", "wrong_kind", "unreadable"]


class SourceRef(Wire):
    id: str
    url: str | None  # None for the user's own files
    title: str

    @field_validator("url")
    @classmethod
    def web_only(cls, value: str | None) -> str | None:
        if value is not None and not re.match(r"https?://", value, re.IGNORECASE):
            raise ValueError("not a web address")
        return value


class Usage(Wire):
    input_tokens: int
    output_tokens: int
    searches: int


class ValuationNote(Wire):
    why: Point
    could_be_wrong: Point
    label: str  # these three are copied from the input, so the page can tell whether the note still fits
    fair: float | None
    price: float


class CompanyOutput(Wire):
    symbol: str
    answers: list[Answer]
    objections: list[Objection]
    red_flags: list[RedFlag]
    story: Story
    documents: list[Document]
    sources: list[SourceRef]
    gaps: list[str]
    by_code: list[str] = Field(default_factory=list)  # questions code answered
    removed_by_review: int
    valuation_note: ValuationNote | None = None
    model: str
    usage: Usage
