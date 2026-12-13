"""Every reason and red flag is read against the pages it cites. Unsupported ones go."""
from langchain.agents import create_agent
from langchain.agents.middleware import ModelCallLimitMiddleware
from langchain.agents.structured_output import ToolStrategy
from pydantic import field_validator

from .contract import Answer, RedFlag, Wire, parse_json_text
from .prompts import REVIEWER
from .sources import SourceRegistry
from .tools import untrusted

BATCH = 8


class ReviewItem(Wire):
    id: str
    supported: bool


class ReviewVerdicts(Wire):
    """One verdict per claim."""

    items: list[ReviewItem]

    _from_text = field_validator("items", mode="before")(parse_json_text)


def _supported(claims: list[tuple[str, str, list[str]]], registry, model, callbacks) -> set[str]:
    agent = create_agent(
        model,
        [],
        system_prompt=REVIEWER,
        middleware=[ModelCallLimitMiddleware(run_limit=4, exit_behavior="error")],
        response_format=ToolStrategy(ReviewVerdicts),
    )
    supported: set[str] = set()
    for start in range(0, len(claims), BATCH):
        batch = claims[start : start + BATCH]
        listed = "\n".join(f"- id {cid} (cites {', '.join(ids)}): {text}" for cid, text, ids in batch)
        cited = dict.fromkeys(i for _, _, ids in batch for i in ids)
        pages = "\n\n".join(untrusted(i, registry.passage(i)) for i in cited)
        state = agent.invoke(
            {"messages": [{"role": "user", "content": f"Claims:\n{listed}\n\nPages:\n{pages}"}]},
            {"callbacks": callbacks},
        )
        supported |= {item.id for item in state["structured_response"].items if item.supported}
    return supported


def review(
    answers: list[Answer],
    red_flags: list[RedFlag],
    registry: SourceRegistry,
    model,
    callbacks: list | None = None,
) -> tuple[list[Answer], list[RedFlag], int]:
    """Returns the answers, the red flags and how many claims were removed."""
    claims = [(f"a:{a.question_id}", a.reason, a.source_ids) for a in answers if a.score is not None]
    claims += [(f"f:{n}", f.detail, f.source_ids) for n, f in enumerate(red_flags)]
    if not claims:
        return answers, red_flags, 0
    ok = _supported(claims, registry, model, callbacks or [])
    checked = [
        a
        if a.score is None or f"a:{a.question_id}" in ok
        else a.model_copy(update={"score": None, "reason": "", "source_ids": []})
        for a in answers
    ]
    flags = [f for n, f in enumerate(red_flags) if f"f:{n}" in ok]
    return checked, flags, sum(cid not in ok for cid, _, _ in claims)
