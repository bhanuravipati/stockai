"""The JSON shape shared with lib/sentiment/types.ts (camelCase on the wire)."""
from typing import TYPE_CHECKING, Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

if TYPE_CHECKING:
    from .sources import SourceRegistry


class Wire(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class ResearchInput(Wire):
    company_name: str
    symbol: str
    exchange: str
    today: str
    numbers: dict[str, Any] = Field(default_factory=dict)


class Source(Wire):
    id: str
    url: str
    title: str


class Answer(Wire):
    question_id: str
    score: int | None = Field(ge=-2, le=2)
    reason: str
    source_ids: list[str]


class RedFlag(Wire):
    type: Literal["auditor", "fraud_action", "default_or_downgrade", "promoter_pledge"]
    detail: str
    source_ids: list[str]


class Usage(Wire):
    input_tokens: int = 0
    output_tokens: int = 0
    searches: int = 0


class ResearchResult(Wire):
    answers: list[Answer]
    red_flags: list[RedFlag]
    change_triggers: list[str]
    sources: list[Source]
    model: str
    usage: Usage
    trace: dict[str, Any] = Field(default_factory=dict)


def validate_result(result: ResearchResult, registry: "SourceRegistry") -> ResearchResult:
    """Drop citations no tool returned; an answer left with none is unanswered."""

    def known(ids: list[str]) -> list[str]:
        return [i for i in ids if registry.has(i)]

    answers = []
    for answer in result.answers:
        ids = known(answer.source_ids)
        answers.append(answer.model_copy(update={"source_ids": ids, "score": answer.score if ids else None}))
    flags = [f.model_copy(update={"source_ids": known(f.source_ids)}) for f in result.red_flags if known(f.source_ids)]
    return result.model_copy(update={"answers": answers, "red_flags": flags, "sources": registry.all()})
