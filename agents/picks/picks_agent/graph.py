"""The run graph: briefs first, then companies three at a time. Spec sections 6 and 12."""
import json
import operator
import re
import sqlite3
from collections.abc import Callable
from datetime import date
from pathlib import Path
from typing import Annotated, TypedDict

from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Send

from .company import CANNED_STEPS, SAMPLE_NOTE, Context, Step, research_company, write_json
from .contract import RunInput
from .lock import run_lock

CONCURRENCY = 3
ECONOMY = "economy"


class RunState(TypedDict, total=False):
    run_id: str
    briefs: Annotated[list[str], operator.add]  # paths, not contents
    finished: Annotated[list[dict], operator.add]  # {"symbol", "state"}


def _slug(topic: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", topic.lower()).strip("-") or "topic"


Brief = Callable[[str, date], dict | None]


def _sample_brief(topic: str, today: date) -> dict | None:
    return {"topic": topic, "facts": [], "sources": [], "note": SAMPLE_NOTE}


def _build(run: RunInput, root: Path, steps: dict[str, Step], progress: Callable[[dict], None], saver, make_brief: Brief):
    folder = root / run.run_id
    by_symbol = {c.symbol: c for c in run.companies}
    topics = [ECONOMY, *dict.fromkeys(c.industry for c in run.companies if c.industry)]

    def send_briefs(state: RunState):
        progress({"step": "briefs", "state": "working"})
        return [Send("brief", {"topic": topic}) for topic in topics]

    def brief(task: dict):
        path = folder / "briefs" / f"{_slug(task['topic'])}.json"
        if not path.exists():
            made = make_brief(task["topic"], date.fromisoformat(run.today))
            write_json(path, made or {"topic": task["topic"], "facts": [], "sources": []})
        return {"briefs": [str(path)]}

    def collect(state: RunState):
        progress({"step": "briefs", "state": "done"})
        return {}

    def send_companies(state: RunState):
        # Send gives a node only what it is passed.
        return [Send("company", {"symbol": c.symbol, "briefs": state["briefs"]}) for c in run.companies]

    def company(task: dict):
        symbol = task["symbol"]
        context = Context(run=run, company=by_symbol[symbol], briefs=task["briefs"], folder=folder / symbol)
        previous = root / run.previous_run_id / symbol if run.previous_run_id else None
        return {"finished": [{"symbol": symbol, "state": research_company(context, steps, previous, progress)}]}

    graph = StateGraph(RunState)
    graph.add_node("brief", brief)
    graph.add_node("collect", collect)
    graph.add_node("company", company)
    graph.add_node("finish", lambda state: {})
    graph.add_conditional_edges(START, send_briefs, ["brief"])
    graph.add_edge("brief", "collect")
    graph.add_conditional_edges("collect", send_companies, ["company"])
    graph.add_edge("company", "finish")
    graph.add_edge("finish", END)
    return graph.compile(checkpointer=saver)


def run(
    run_input: RunInput, root: Path, steps: dict[str, Step] = CANNED_STEPS, progress: Callable[[dict], None] = lambda line: None, brief: Brief = _sample_brief,
) -> list[dict]:
    """Starts the run, or carries on where a stopped one left off. Returns each company's state."""
    folder = root / run_input.run_id
    with run_lock(folder):
        # A resumed run keeps what it was first given: saved steps were made from it.
        saved = folder / "input.json"
        if saved.exists():
            run_input = RunInput.model_validate(json.loads(saved.read_text(encoding="utf-8")))
        else:
            write_json(saved, run_input.model_dump(by_alias=True))
        connection = sqlite3.connect(root / "checkpoints.sqlite", check_same_thread=False, timeout=30)
        try:
            app = _build(run_input, root, steps, progress, SqliteSaver(connection), brief)
            config = {"configurable": {"thread_id": run_input.run_id}, "max_concurrency": CONCURRENCY}
            started = app.get_state(config).values
            state = app.invoke(None if started else {"run_id": run_input.run_id}, config, durability="sync")
            return state.get("finished", [])
        finally:
            connection.close()
