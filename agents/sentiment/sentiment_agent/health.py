"""One portfolio health check: four analysts at once, a reviewer, then a lead who writes it up.

`python -m sentiment_agent.health`: HealthInput JSON on stdin, HealthResult JSON on stdout. Code (lib/portfolio)
works out the figures before this runs and the sentiment after it; nothing here chooses the sentiment.
"""
import json
import os
import re
import sys
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

from dotenv import load_dotenv
from langchain.agents import create_agent
from langchain.agents.middleware import ModelCallLimitMiddleware
from langchain.agents.structured_output import ToolStrategy
from langchain_core.callbacks import UsageMetadataCallbackHandler
from pydantic import Field, field_validator

from .budget import ReportWhenSpent
from .contract import Answer, RedFlag, Source, Usage, Wire, parse_json_text
from .health_prompts import ANALYST, FOCUS, WRITER
from .review import review_with_trims
from .search_backends import SearchBackend
from .sources import SourceRegistry
from .tools import Limits, make_tools

LIMITS = Limits(max_tool_calls_per_agent=10)
RECENT_DAYS = 180
MAX_EVENTS = 4
MAX_POINTS = 4
WRITING_ATTEMPTS = 2


class HealthQuestion(Wire):
    id: str
    segment: str
    text: str


class Evidence(Wire):
    """A figure the code already worked out."""

    id: str
    text: str


class Headline(Wire):
    title: str
    url: str
    date: str


class HealthInput(Wire):
    company_name: str
    symbol: str
    exchange: str
    sector: str | None = None
    industry: str | None = None
    today: str
    questions: list[HealthQuestion]
    evidence: list[Evidence] = Field(default_factory=list)
    headlines: list[Headline] = Field(default_factory=list)


class EventDraft(Wire):
    date: str | None = None
    what: str
    impact: int = Field(ge=-2, le=2)
    source_ids: list[str]


class CheckedFlag(RedFlag):
    """Models tend to report clean checks too, so they must say which it is."""

    problem_exists: bool


class SegmentReport(Wire):
    """One analyst's findings."""

    answers: list[Answer]
    events: list[EventDraft] = Field(default_factory=list)
    red_flags: list[CheckedFlag] = Field(default_factory=list)

    _from_text = field_validator("answers", "events", "red_flags", mode="before")(parse_json_text)


class Event(Wire):
    id: str
    segment: str
    date: str | None
    text: str
    impact: int
    source_ids: list[str]


class Point(Wire):
    title: str
    text: str
    based_on: list[str]

    _from_text = field_validator("based_on", mode="before")(parse_json_text)


class Narrative(Wire):
    """The write-up."""

    headline: Point | None = None
    past: Point | None = None
    now: Point | None = None
    next: Point | None = None
    drivers: list[Point] = Field(default_factory=list)
    risks: list[Point] = Field(default_factory=list)
    watch: list[Point] = Field(default_factory=list)

    _from_text = field_validator("headline", "past", "now", "next", "drivers", "risks", "watch", mode="before")(parse_json_text)


class HealthResult(Wire):
    answers: list[Answer]
    events: list[Event]
    red_flags: list[RedFlag]
    narrative: Narrative
    sources: list[Source]
    gaps: list[str]
    removed_by_review: int
    model: str
    usage: Usage


def _research(segment: str, input: HealthInput, model, backend, registry, limits, callbacks, log, headlines) -> SegmentReport:
    questions = [q for q in input.questions if q.segment == segment]
    agent = create_agent(
        model,
        make_tools(registry, backend, limits, log),
        system_prompt=ANALYST.format(
            segment=segment,
            focus=FOCUS[segment],
            company=input.company_name,
            symbol=input.symbol,
            exchange=input.exchange,
            sector=input.sector or "not known",
            industry=input.industry or "not known",
            today=input.today,
            questions="\n".join(f"- {q.id}: {q.text}" for q in questions),
            headlines=headlines if segment == "news" else "",
        ),
        middleware=[
            ReportWhenSpent(log, limits.max_tool_calls_per_agent, "SegmentReport"),
            ModelCallLimitMiddleware(run_limit=limits.max_tool_calls_per_agent + 10, exit_behavior="error"),
        ],
        response_format=ToolStrategy(SegmentReport),
    )
    state = agent.invoke(
        {"messages": [{"role": "user", "content": f"Research {input.company_name} ({input.exchange}: {input.symbol})."}]},
        {"callbacks": callbacks, "recursion_limit": 100},
    )
    searches = [c for c in log if c["tool"] == "web_search"]
    if not log:
        raise RuntimeError("it did not look anything up")
    if searches and all(c.get("failed") for c in searches):
        raise RuntimeError("the web search was not available")
    asked = {q.id for q in questions}
    report: SegmentReport = state["structured_response"]
    return report.model_copy(update={"answers": [a for a in report.answers if a.question_id in asked]})


def recent(day: str | None, today: str) -> tuple[bool, str | None]:
    """Whether an event belongs in a picture of now, and its date if it is a real one."""
    try:
        when = date.fromisoformat(day or "")
    except ValueError:
        return True, None
    now = date.fromisoformat(today)
    return now - timedelta(days=RECENT_DAYS) <= when <= now, when.isoformat()


_NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")


def _numbers(text: str) -> set[float]:
    return {float(n.replace(",", "")) for n in _NUMBER.findall(text)}


def problem_with(point: Point, evidence: dict[str, str], always: set[float]) -> str | None:
    """Why a written point cannot be kept, or None when its evidence backs it."""
    known = [i for i in point.based_on if i in evidence]
    if not known:
        return "it names no evidence id from the list"
    if leaked := [i for i in evidence if "_" in i and i in f"{point.title} {point.text}"]:
        return f"it shows the evidence id {leaked[0]} to the reader"
    stray = _numbers(f"{point.title} {point.text}") - set().union(always, *(_numbers(evidence[i]) for i in known))
    if stray:
        return f"the figure {min(stray):g} is not in the evidence it names"
    return None


def write_up(input: HealthInput, evidence: dict[str, str], model, callbacks) -> Narrative:
    """The lead's account of past, now and next. Points their evidence does not back are dropped."""
    if not evidence:
        return Narrative()
    year = int(input.today[:4])
    always = _numbers(input.company_name) | {float(year), float(year + 1)}
    agent = create_agent(
        model,
        [],
        system_prompt=WRITER.format(company=input.company_name, industry=input.industry or "not known", today=input.today),
        middleware=[ModelCallLimitMiddleware(run_limit=4, exit_behavior="error")],
        response_format=ToolStrategy(Narrative),
    )
    listed = "\n".join(f"- {i}: {text}" for i, text in evidence.items())
    kept = Narrative()
    problems: list[str] = []
    for _ in range(WRITING_ATTEMPTS):
        again = "\n\nYour last version had these problems. Write all of it again without them:\n" + "\n".join(problems) if problems else ""
        state = agent.invoke({"messages": [{"role": "user", "content": f"Evidence:\n{listed}{again}"}]}, {"callbacks": callbacks})
        draft: Narrative = state["structured_response"]
        problems = []

        def check(name: str, point: Point | None) -> Point | None:
            if point is None:
                return None
            if why := problem_with(point, evidence, always):
                problems.append(f'- {name} "{point.title}": {why}.')
                return None
            return point.model_copy(update={"based_on": [i for i in dict.fromkeys(point.based_on) if i in evidence]})

        update = {}
        for name in ("headline", "past", "now", "next"):
            update[name] = check(name, getattr(draft, name)) or getattr(kept, name)
        for name in ("drivers", "risks", "watch"):
            good = [p for p in (check(name, p) for p in getattr(draft, name)) if p]
            update[name] = max(good[:MAX_POINTS], getattr(kept, name), key=len)
        kept = Narrative(**update)
        if not problems:
            break
    return kept


def run_health(
    input: HealthInput,
    model,
    backend: SearchBackend,
    limits: Limits = LIMITS,
    progress: Callable[[str, str], None] = lambda step, state: None,
) -> HealthResult:
    usage = UsageMetadataCallbackHandler()
    registry = SourceRegistry()
    segments = list(dict.fromkeys(q.segment for q in input.questions))
    logs: dict[str, list] = {s: [] for s in segments}

    rows = []
    for h in input.headlines:
        try:
            source_id = registry.add(h.url, h.title)
        except ValueError:
            continue
        registry.add_passage(source_id, f"{h.date}: {h.title}")
        rows.append(f"[{source_id}] {h.date} {h.title} {h.url}")
    headlines = "\nHeadlines already found; open the ones that matter:\n" + "\n".join(rows) if rows else ""

    def analyst(segment: str) -> SegmentReport | Exception:
        progress(segment, "working")
        try:
            return _research(segment, input, model, backend, registry, limits, [usage], logs[segment], headlines)
        except Exception as error:  # one analyst must not cost the others their work
            print(f"The {segment} analyst failed: {error}", file=sys.stderr)
            return error
        finally:
            progress(segment, "done")

    with ThreadPoolExecutor(max_workers=max(1, len(segments))) as pool:
        found = dict(zip(segments, pool.map(analyst, segments)))
    reports = {s: r for s, r in found.items() if isinstance(r, SegmentReport)}
    if not reports:
        raise RuntimeError(f"None of the analysts could finish. {next(iter(found.values()), 'There were no questions.')}")
    gaps = [f"{s}: {error}" for s, error in found.items() if isinstance(error, Exception)]

    progress("review", "working")

    def known(ids: list[str]) -> list[str]:
        return [i for i in dict.fromkeys(ids) if registry.has(i)]

    claims: list[Answer] = []
    events: dict[str, tuple[str, str | None, EventDraft]] = {}
    flags: list[RedFlag] = []
    for segment, report in reports.items():
        for a in {a.question_id: a for a in report.answers}.values():
            ids = known(a.source_ids)
            claims.append(a.model_copy(update={"source_ids": ids, "score": a.score if ids else None, "reason": a.reason if ids else ""}))
        usable = [(e, *recent(e.date, input.today)) for e in report.events if known(e.source_ids)]
        for n, (e, is_recent, day) in enumerate([u for u in usable if u[1]][:MAX_EVENTS]):
            event_id = f"{segment}_event_{n + 1}"
            events[event_id] = (segment, day, e)
            text = f"On {day}: {e.what}" if day else e.what
            claims.append(Answer(question_id=event_id, score=e.impact, reason=text, source_ids=known(e.source_ids)))
        flags += [
            RedFlag(type=f.type, detail=f.detail, source_ids=known(f.source_ids))
            for f in report.red_flags
            if f.problem_exists and known(f.source_ids)
        ]
    checked, flags, removed, _ = review_with_trims(claims, flags, registry, model, [usage], backend)

    answers = [a for a in checked if a.question_id not in events]
    timeline = []
    for a in checked:
        if a.question_id not in events or a.score is None:
            continue
        segment, day, _ = events[a.question_id]
        prefix = f"On {day}: "
        # A rewritten claim keeps its date only if the reviewer kept it.
        dated = bool(day) and a.reason.startswith(prefix)
        timeline.append(
            Event(
                id=a.question_id, segment=segment, date=day if dated else None,
                text=a.reason.removeprefix(prefix) if dated else a.reason, impact=a.score, source_ids=a.source_ids,
            )
        )
    progress("review", "done")

    progress("report", "working")
    evidence = {e.id: e.text for e in input.evidence}
    evidence |= {a.question_id: a.reason for a in answers if a.score is not None}
    evidence |= {e.id: f"{e.date or 'Recently'}: {e.text}" for e in timeline}
    evidence |= {f"flag_{n}": f"Serious problem: {f.detail}" for n, f in enumerate(flags, 1)}
    try:
        narrative = write_up(input, evidence, model, [usage])
    except Exception as error:  # the checked findings are worth keeping without the write-up
        print(f"The write-up failed: {error}", file=sys.stderr)
        narrative = Narrative()
        gaps.append("write-up: the summary could not be written, so only the findings are shown")

    cited = {i for a in [*answers, *timeline, *flags] for i in a.source_ids}
    counts = usage.usage_metadata
    return HealthResult(
        answers=answers,
        events=timeline,
        red_flags=flags,
        narrative=narrative,
        sources=[s for s in registry.all() if s.id in cited],
        gaps=gaps,
        removed_by_review=len(removed),
        model=next(iter(counts), getattr(model, "model_name", "unknown")),
        usage=Usage(
            input_tokens=sum(u["input_tokens"] for u in counts.values()),
            output_tokens=sum(u["output_tokens"] for u in counts.values()),
            searches=sum(c["tool"] == "web_search" for log in logs.values() for c in log),
        ),
    )


def main(stdin: str | None = None) -> int:
    try:
        model_name = (os.environ.get("PORTFOLIO_MODEL") or os.environ.get("SENTIMENT_MODEL") or "").strip()
        if not model_name:
            raise RuntimeError("No model is set. Set SENTIMENT_MODEL (or PORTFOLIO_MODEL) to provider:model in .env.")
        from langchain.chat_models import init_chat_model

        from .search_backends import DuckDuckGoBackend

        def report_progress(step: str, state: str) -> None:
            print("PROGRESS " + json.dumps({"step": step, "state": state}), file=sys.stderr, flush=True)

        raw = stdin if stdin is not None else sys.stdin.buffer.read().decode("utf-8")
        result = run_health(
            HealthInput.model_validate_json(raw), init_chat_model(model_name, max_retries=8), DuckDuckGoBackend(), progress=report_progress
        )
        sys.stdout.buffer.write(result.model_dump_json(by_alias=True).encode("utf-8"))
        return 0
    except Exception as error:
        print(f"The health check failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    load_dotenv()
    raise SystemExit(main())
