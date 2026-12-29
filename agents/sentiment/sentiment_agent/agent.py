"""One run, in order: identity, question plan, a lead with specialists, reviewer. Code compiles the answers."""
import json
from collections.abc import Callable
from pathlib import Path

from deepagents import create_deep_agent
from langchain.agents import create_agent
from langchain.agents.middleware import AgentMiddleware, ModelCallLimitMiddleware
from langchain.agents.structured_output import ToolStrategy
from langchain_core.callbacks import UsageMetadataCallbackHandler
from langchain_core.messages import AIMessage, ToolMessage
from pydantic import ValidationError, field_validator

from .budget import ReportWhenSpent
from .contract import (
    Answer,
    CompanyProfile,
    Proposal,
    Question,
    QuestionPlan,
    RedFlag,
    ResearchInput,
    ResearchResult,
    Usage,
    Wire,
    parse_json_text,
    validate_result,
)
from .identity import build_profile, select_packs
from .data_tools import StockDataServer, make_data_tools
from .prompts import DATA_NOTE, FOCUS, LEAD, PROPOSE, SPECIALIST
from .questions import gate, researched, resolve
from .review import review_with_trims
from .search_backends import SearchBackend
from .sources import SourceRegistry
from .tools import Limits, make_tools

PILLARS = ("macro", "edge", "execution")
# Models often update the to-do list around each delegation, and may retry one.
LEAD_CALLS_BASE, LEAD_CALLS_EACH = 8, 3
RECURSION_LIMIT = 120
# The page step each specialist fills in.
STEPS = {"macro": "outlook", "edge": "strengths", "execution": "management", "valuation": "valuation", "financials": "numbers"}


class CheckedFlag(RedFlag):
    """A red-flag check. Models tend to report clean checks too, so they must say which it is."""

    problem_exists: bool


class PillarFindings(Wire):
    """One specialist's report."""

    answers: list[Answer]
    red_flags: list[CheckedFlag]
    change_triggers: list[str]

    _from_text = field_validator("answers", "red_flags", "change_triggers", mode="before")(parse_json_text)


def load_catalog() -> dict:
    """The core list and company-type packs, exported from lib/sentiment/questions.ts."""
    return json.loads(Path(__file__).with_name("questions.json").read_text(encoding="utf-8"))


def load_questions() -> list[dict[str, str]]:
    """The core questions the agent answers; Yahoo figures answer the rest."""
    catalog = load_catalog()
    by_code = set(catalog["byCode"])
    return [q for q in catalog["core"] if q["id"] not in by_code]


class Progress(AgentMiddleware):
    """Says when a specialist starts and finishes."""

    def __init__(self, step: str, progress: Callable[[str, str], None]) -> None:
        super().__init__()
        self.step, self.progress = step, progress

    def before_agent(self, state, runtime):
        self.progress(self.step, "working")

    def after_agent(self, state, runtime):
        self.progress(self.step, "done")


def build_agent(
    input: ResearchInput,
    groups: dict[str, list[Question]],
    model,
    backend,
    limits,
    progress,
    data_server: StockDataServer | None = None,
):
    """The graph, the source table it fills, and each specialist's tool log."""
    registry = SourceRegistry()
    logs: dict[str, list] = {name: [] for name in groups}
    numbers = f"\nFigures already collected from Yahoo Finance:\n{json.dumps(input.numbers)}" if input.numbers else ""
    data_note = DATA_NOTE.format(symbol=input.symbol, exchange=input.exchange) if data_server else ""
    # Room for every allowed tool call, plus notes and the final report.
    specialist_calls = limits.max_tool_calls_per_agent + (limits.max_data_calls_per_agent if data_server else 0) + 12

    subagents = []
    for name, mine in groups.items():
        subagents.append(
            {
                "name": name,
                "description": f"Researches {FOCUS[name]}.",
                "system_prompt": SPECIALIST.format(
                    pillar=name,
                    focus=FOCUS[name],
                    company=input.company_name,
                    symbol=input.symbol,
                    exchange=input.exchange,
                    today=input.today,
                    questions="\n".join(f"- {q.id}: {q.text}" for q in mine),
                    numbers=numbers,
                    data_note=data_note,
                ),
                "tools": make_tools(registry, backend, limits, logs[name])
                + (make_data_tools(data_server, registry, limits, logs[name]) if data_server else []),
                "middleware": [
                    Progress(STEPS[name], progress),
                    ReportWhenSpent(logs[name], limits.max_tool_calls_per_agent),
                    ModelCallLimitMiddleware(run_limit=specialist_calls, exit_behavior="error"),
                ],
                "response_format": ToolStrategy(PillarFindings),
            }
        )

    graph = create_deep_agent(
        model=model,
        system_prompt=LEAD.format(names=", ".join(groups), count=len(groups)),
        subagents=subagents,
        middleware=[ModelCallLimitMiddleware(run_limit=LEAD_CALLS_BASE + LEAD_CALLS_EACH * len(groups), exit_behavior="error")],
    )
    return graph, registry, logs


def _propose(profile: CompanyProfile, packs: list[str], catalog: dict, model, callbacks) -> Proposal:
    asked = resolve(QuestionPlan(packs=packs), catalog)
    agent = create_agent(
        model,
        [],
        system_prompt=PROPOSE.format(
            profile=profile.model_dump_json(by_alias=True, exclude={"sources"}),
            questions="\n".join(f"- {q.id} ({q.pillar}): {q.text}" for q in asked),
        ),
        middleware=[ModelCallLimitMiddleware(run_limit=4, exit_behavior="error")],
        response_format=ToolStrategy(Proposal),
    )
    state = agent.invoke(
        {"messages": [{"role": "user", "content": "Propose changes to the question list."}]},
        {"callbacks": callbacks},
    )
    return state["structured_response"]


def _reports(messages, names) -> dict[str, PillarFindings]:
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
        if isinstance(message, ToolMessage) and pillar in names:
            try:
                reports[pillar] = PillarFindings.model_validate_json(message.text)
            except ValidationError:
                continue
    return reports


def run_research(
    input: ResearchInput,
    model,
    backend: SearchBackend,
    limits: Limits = Limits(),
    progress: Callable[[str, str], None] = lambda step, state: None,
    data_server: StockDataServer | None = None,
    data_off: str = "not started",
) -> ResearchResult:
    """Identity, question plan, specialists, reviewer. The caller scores the result."""
    usage = UsageMetadataCallbackHandler()
    catalog = load_catalog()
    identity_log: list = []

    progress("company", "working")
    if not input.facts.price:
        raise RuntimeError(f"There is no current price for {input.symbol}.")
    if input.saved:
        profile, plan = input.saved.profile, input.saved.plan
    else:
        profile = build_profile(input, input.facts, model, backend, limits, identity_log, [usage])
        packs = select_packs(profile)
        plan = gate(_propose(profile, packs, catalog, model, [usage]), packs, catalog)
    questions = resolve(plan, catalog)
    groups = researched(questions, catalog)
    progress("company", "done")

    graph, registry, logs = build_agent(input, groups, model, backend, limits, progress, data_server)
    state = graph.invoke(
        {"messages": [{"role": "user", "content": f"Research {input.company_name} ({input.exchange}: {input.symbol})."}]},
        {"callbacks": [usage], "recursion_limit": RECURSION_LIMIT},
    )

    reports = _reports(state["messages"], groups)
    missing = [name for name in groups if name not in reports]
    if missing:
        raise RuntimeError(f"These specialists never reported: {', '.join(missing)}.")
    for name in groups:
        searches = [c for c in logs[name] if c["tool"] == "web_search"]
        if searches and all(c.get("failed") for c in searches):
            raise RuntimeError(f"The {name} specialist could not search the web, so nothing was saved.")
    if not registry.all():
        raise RuntimeError("The web search returned no search results, so nothing can be verified.")

    answers: dict[str, Answer] = {}
    red_flags: list[RedFlag] = []
    triggers: list[str] = []
    for name, mine in groups.items():
        if not logs[name]:
            continue  # it never searched, so nothing it says is evidence
        allowed = {q.id for q in mine}
        answers.update({a.question_id: a for a in reports[name].answers if a.question_id in allowed})
        red_flags.extend(
            RedFlag(type=f.type, detail=f.detail, source_ids=f.source_ids)
            for f in reports[name].red_flags
            if f.problem_exists
        )
        triggers.extend(reports[name].change_triggers)

    cited = validate_result(
        ResearchResult(
            answers=list(answers.values()),
            red_flags=red_flags,
            change_triggers=triggers,
            sources=[],
            model="",
            usage=Usage(),
        ),
        registry,
    )
    progress("verdict", "working")
    checked, flags, removed, trimmed = review_with_trims(cited.answers, cited.red_flags, registry, model, [usage], backend)

    every_log = [identity_log, *logs.values()]
    return cited.model_copy(
        update={
            "answers": checked,
            "red_flags": flags,
            "removed_by_review": len(removed),
            "trimmed_by_review": [t["id"].removeprefix("a:") for t in trimmed if t["id"].startswith("a:")],
            "profile": profile,
            "question_plan": plan,
            "questions": questions,
            "model": next(iter(usage.usage_metadata), getattr(model, "model_name", "unknown")),
            "usage": Usage(
                input_tokens=sum(u["input_tokens"] for u in usage.usage_metadata.values()),
                output_tokens=sum(u["output_tokens"] for u in usage.usage_metadata.values()),
                searches=sum(c["tool"] == "web_search" for log in every_log for c in log),
            ),
            "trace": {
                "plan": [t["content"] for t in state.get("todos", [])],
                "toolCalls": logs,
                "identityCalls": identity_log,
                "removedClaims": removed,
                "trimmedClaims": trimmed,
                "sourcesByQuestion": {a.question_id: a.source_ids for a in checked},
                "dataTools": "on" if data_server else f"off: {data_off}",
            },
        }
    )
