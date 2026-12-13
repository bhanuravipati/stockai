"""A lead deep agent with one specialist per AI-answered pillar. Code, not the model, compiles the answers."""
import json
from pathlib import Path

from deepagents import create_deep_agent
from langchain.agents.middleware import AgentMiddleware, ModelCallLimitMiddleware
from langchain.agents.structured_output import ToolStrategy
from langchain_core.callbacks import UsageMetadataCallbackHandler
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from pydantic import ValidationError, field_validator

from .contract import Answer, RedFlag, ResearchInput, ResearchResult, Usage, Wire, validate_result
from .prompts import FOCUS, LEAD, SPECIALIST
from .search_backends import SearchBackend
from .sources import SourceRegistry
from .tools import Limits, make_tools

PILLARS = ("macro", "edge", "execution")
LEAD_MODEL_CALLS = 10
RECURSION_LIMIT = 120


class CheckedFlag(RedFlag):
    """A red-flag check. Models tend to report clean checks too, so they must say which it is."""

    problem_exists: bool


class PillarFindings(Wire):
    """One specialist's report."""

    answers: list[Answer]
    red_flags: list[CheckedFlag]
    change_triggers: list[str]

    @field_validator("answers", "red_flags", "change_triggers", mode="before")
    @classmethod
    def _list_written_as_text(cls, value):
        """Small models sometimes send a list as a JSON string."""
        if isinstance(value, str):
            try:
                return json.loads(value)
            except json.JSONDecodeError:
                return value
        return value


class ReportWhenSpent(AgentMiddleware):
    """Once the budget is used, asks for the report in a fresh conversation.

    A "stop searching" message is not enough, and neither is removing the tools: small
    models copy the earlier calls in their history. So the history is replaced by the
    task and the pages collected.
    """

    def __init__(self, log: list, limit: int) -> None:
        super().__init__()
        self.log, self.limit = log, limit

    def wrap_model_call(self, request, handler):
        if len(self.log) < self.limit:
            return handler(request)
        return handler(request.override(tools=[], messages=[HumanMessage(self._brief(request.messages))]))

    @staticmethod
    def _brief(messages) -> str:
        task = next((m.text for m in messages if isinstance(m, HumanMessage)), "")
        results = [m.text for m in messages if isinstance(m, ToolMessage)]
        pages = [t for t in results if "<untrusted-web-page" in t]
        rejected = [t for t in results if t.startswith("Error:") and "PillarFindings" in t]
        parts = [task, "Your searches are used up. These are the pages you collected. File your report now.", *pages]
        if rejected:
            parts.append(f"Your last report was rejected, so correct it. {rejected[-1]}")
        return "\n\n".join(parts)


def load_catalog() -> dict:
    """The core list and company-type packs, exported from lib/sentiment/questions.ts."""
    return json.loads(Path(__file__).with_name("questions.json").read_text(encoding="utf-8"))


def load_questions() -> list[dict[str, str]]:
    """The core questions the agent answers; Yahoo figures answer the rest."""
    return [q for q in load_catalog()["core"] if q["pillar"] != "reality"]


def build_agent(input: ResearchInput, model, backend: SearchBackend, limits: Limits):
    """The graph, the source table it fills, and each specialist's tool log."""
    registry = SourceRegistry()
    logs: dict[str, list] = {pillar: [] for pillar in PILLARS}
    numbers = f"\nFigures already collected from Yahoo Finance:\n{json.dumps(input.numbers)}" if input.numbers else ""
    # Room for every allowed tool call, plus notes and the final report.
    specialist_calls = limits.max_tool_calls_per_agent + 12

    subagents = []
    for pillar in PILLARS:
        questions = "\n".join(f"- {q['id']}: {q['text']}" for q in load_questions() if q["pillar"] == pillar)
        subagents.append(
            {
                "name": pillar,
                "description": f"Researches {FOCUS[pillar]}.",
                "system_prompt": SPECIALIST.format(
                    pillar=pillar,
                    focus=FOCUS[pillar],
                    company=input.company_name,
                    symbol=input.symbol,
                    exchange=input.exchange,
                    today=input.today,
                    questions=questions,
                    numbers=numbers,
                ),
                "tools": make_tools(registry, backend, limits, logs[pillar]),
                "middleware": [
                    ReportWhenSpent(logs[pillar], limits.max_tool_calls_per_agent),
                    ModelCallLimitMiddleware(run_limit=specialist_calls, exit_behavior="error"),
                ],
                "response_format": ToolStrategy(PillarFindings),
            }
        )

    graph = create_deep_agent(
        model=model,
        system_prompt=LEAD.format(names=", ".join(PILLARS)),
        subagents=subagents,
        middleware=[ModelCallLimitMiddleware(run_limit=LEAD_MODEL_CALLS, exit_behavior="error")],
    )
    return graph, registry, logs


def _reports(messages) -> dict[str, PillarFindings]:
    """What each specialist returned, read straight from its tool message."""
    pillar_by_call = {
        c["id"]: c["args"].get("subagent_type")
        for m in messages
        if isinstance(m, AIMessage)
        for c in m.tool_calls
        if c["name"] == "task"
    }
    reports = {}
    for message in messages:
        pillar = pillar_by_call.get(getattr(message, "tool_call_id", None))
        if isinstance(message, ToolMessage) and pillar in PILLARS:
            try:
                reports[pillar] = PillarFindings.model_validate_json(message.text)
            except ValidationError:
                continue
    return reports


def run_research(input: ResearchInput, model, backend: SearchBackend, limits: Limits = Limits()) -> ResearchResult:
    graph, registry, logs = build_agent(input, model, backend, limits)
    usage = UsageMetadataCallbackHandler()
    state = graph.invoke(
        {"messages": [{"role": "user", "content": f"Research {input.company_name} ({input.exchange}: {input.symbol})."}]},
        {"callbacks": [usage], "recursion_limit": RECURSION_LIMIT},
    )

    reports = _reports(state["messages"])
    missing = [p for p in PILLARS if p not in reports]
    if missing:
        raise RuntimeError(f"These specialists never reported: {', '.join(missing)}.")
    for pillar in PILLARS:
        searches = [c for c in logs[pillar] if c["tool"] == "web_search"]
        if searches and all(c.get("failed") for c in searches):
            raise RuntimeError(f"The {pillar} specialist could not search the web, so nothing was saved.")
    if not registry.all():
        raise RuntimeError("The web search returned no search results, so nothing can be verified.")

    questions = load_questions()
    answers: dict[str, Answer] = {}
    red_flags: list[RedFlag] = []
    triggers: list[str] = []
    for pillar in PILLARS:
        if not logs[pillar]:
            continue  # it never searched, so nothing it says is evidence
        allowed = {q["id"] for q in questions if q["pillar"] == pillar}
        answers.update({a.question_id: a for a in reports[pillar].answers if a.question_id in allowed})
        red_flags.extend(
            RedFlag(type=f.type, detail=f.detail, source_ids=f.source_ids)
            for f in reports[pillar].red_flags
            if f.problem_exists
        )
        triggers.extend(reports[pillar].change_triggers)

    result = validate_result(
        ResearchResult(
            answers=list(answers.values()),
            red_flags=red_flags,
            change_triggers=triggers,
            sources=[],
            model=next(iter(usage.usage_metadata), getattr(model, "model_name", "unknown")),
            usage=Usage(
                input_tokens=sum(u["input_tokens"] for u in usage.usage_metadata.values()),
                output_tokens=sum(u["output_tokens"] for u in usage.usage_metadata.values()),
                searches=sum(c["tool"] == "web_search" for log in logs.values() for c in log),
            ),
        ),
        registry,
    )
    trace = {
        "plan": [t["content"] for t in state.get("todos", [])],
        "toolCalls": logs,
        "sourcesByQuestion": {a.question_id: a.source_ids for a in result.answers},
    }
    return result.model_copy(update={"trace": trace})
