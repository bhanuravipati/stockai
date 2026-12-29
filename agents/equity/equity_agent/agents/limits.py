"""What keeps an agent inside its budget, its deadline and its job."""
import json
import time
from collections.abc import Callable
from dataclasses import dataclass

from langchain.agents.middleware import AgentMiddleware
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.errors import GraphBubbleUp
from sentiment_agent.tools import untrusted

from ..tools.save_tools import CORRECT, PLAN_PATH, Rounds, findings_path

Progress = Callable[[str, str], None]
REFUSED = "Refused: "


class RunTimedOut(RuntimeError):
    """The run passed its deadline."""


@dataclass(frozen=True)
class Limits:
    max_steps: int = 15  # model calls per specialist
    wrap_up_at: int = 12  # after this many, only saving is left
    orchestrator_steps: int = 20
    run_seconds: int = 600
    max_followups: int = 1


class ReportProgress(AgentMiddleware):
    def __init__(self, step: str, progress: Progress) -> None:
        super().__init__()
        self.step, self.progress = step, progress

    def before_agent(self, state, runtime):
        self.progress(self.step, "working")

    def after_agent(self, state, runtime):
        self.progress(self.step, "done")


class NewRound(AgentMiddleware):
    """Marks the start of a follow-up, so that its findings are added to the earlier ones."""

    def __init__(self, rounds: Rounds) -> None:
        super().__init__()
        self.rounds = rounds

    def before_agent(self, state, runtime):
        self.rounds.earlier = self.rounds.saved


class Deadline(AgentMiddleware):
    """`at` is a time.monotonic() value, shared by every agent of a run."""

    def __init__(self, at: float) -> None:
        super().__init__()
        self.at = at

    def before_model(self, state, runtime):
        if time.monotonic() > self.at:
            raise RunTimedOut("The research took longer than its time limit.")


class WrapUp(AgentMiddleware):
    """After `at` model calls, leaves only the save tool and asks for the findings in a fresh conversation.

    Asking alone is not enough: small models copy the earlier calls in their history. So the
    history is replaced by the task and what the agent has read.
    """

    def __init__(self, at: int, save_tool: str = "save_findings") -> None:
        super().__init__()
        self.at, self.save_tool = at, save_tool

    def wrap_model_call(self, request, handler):
        used = request.state.get("run_model_call_count", 0)
        if used < self.at:
            return handler(request)
        tools = [t for t in request.tools if getattr(t, "name", None) == self.save_tool]
        return handler(request.override(tools=tools, messages=[HumanMessage(self._brief(request.messages, may_correct=used <= self.at + 1))]))

    def wrap_tool_call(self, request, handler):
        call = request.tool_call
        if request.state.get("run_model_call_count", 0) > self.at and call["name"] != self.save_tool:
            return ToolMessage(
                f"{REFUSED}no steps are left for {call['name']}. Call {self.save_tool}.", tool_call_id=call["id"], name=call["name"]
            )
        return handler(request)

    def _brief(self, messages, may_correct: bool) -> str:
        task = next((m.text for m in messages if isinstance(m, HumanMessage)), "")
        replies = [m for m in messages if isinstance(m, ToolMessage)]
        read = [m.text for m in replies if m.name != self.save_tool and not m.text.startswith((REFUSED, "Error"))]
        parts = [task, "Your research steps are used up. This is everything you collected.", *read]
        saves = [c["args"] for m in messages if isinstance(m, AIMessage) for c in m.tool_calls if c["name"] == self.save_tool]
        outcome = next((m.text for m in reversed(replies) if m.name == self.save_tool), None)
        if outcome:
            parts.append(f"You last called {self.save_tool} with:\n{json.dumps(saves[-1], ensure_ascii=False)}\nIt answered: {outcome}")
        if outcome and outcome.startswith("Saved") and CORRECT in outcome and may_correct:
            parts.append(f"Call {self.save_tool} once more with your complete findings. Leave out or correct what it listed.")
        elif outcome and outcome.startswith("Saved"):
            parts.append("Your findings are saved. Return the SubAgentPointer now.")
        else:
            parts.append(f"Call {self.save_tool} now with your complete findings. List in gaps whatever you did not get to.")
        return "\n\n".join(parts)


class MarkUntrusted(AgentMiddleware):
    """Text opened straight from a file is marked as information, as the reading tools already do."""

    TOOLS = ("read_file", "grep", "glob", "ls")

    def wrap_tool_call(self, request, handler):
        result = handler(request)
        args = request.tool_call["args"]
        path = str(args.get("file_path") or args.get("path") or "/")
        opened = request.tool_call["name"] in self.TOOLS and isinstance(result, ToolMessage) and result.status != "error"
        if opened and not path.startswith("/skills/"):
            return result.model_copy(update={"content": untrusted(path, result.text)})
        return result


class TaskBudget(AgentMiddleware):
    """Rules for delegating: plan first, known specialists only, and at most one follow-up round.

    A specialist that crashes or saves nothing is reported to the orchestrator as such, so the
    others' work survives and the gap is known.
    """

    def __init__(self, domains: dict[str, str], max_followups: int) -> None:
        super().__init__()
        self.domains, self.max_followups = domains, max_followups

    def wrap_tool_call(self, request, handler):
        call = request.tool_call
        if call["name"] != "task":
            return handler(request)

        def answer(text: str) -> ToolMessage:
            return ToolMessage(text, tool_call_id=call["id"], name="task")

        agent = call["args"].get("subagent_type")
        if agent not in self.domains:
            return answer(f"{REFUSED}there is no {agent}. The specialists are: {', '.join(self.domains)}.")
        files = request.state.get("files") or {}
        if PLAN_PATH not in files:
            return answer(f"{REFUSED}call save_plan first, on its own; the specialists read the plan.")
        rounds, earlier_now = self._history(request.state["messages"], call["id"])
        if agent in earlier_now:
            return answer(f"{REFUSED}{agent} was already called in this step.")

        path = findings_path(self.domains[agent])
        if any(agent in names for names in rounds):
            if self._followups(rounds) >= self.max_followups:
                return answer(f"{REFUSED}the follow-up round is used. Finish with what you have.")
            if path in files:
                note = (
                    f"\n\nThis is a follow-up. Your earlier findings are in {path}: read that file first. "
                    "What you save now is added to them, and replaces a metric with the same name and period."
                )
                args = {**call["args"], "description": call["args"].get("description", "") + note}
                request = request.override(tool_call={**call, "args": args})

        try:
            result = handler(request)
        except (RunTimedOut, GraphBubbleUp):
            raise
        except Exception as error:  # one specialist's failure must not discard the others' findings
            return answer(f"The {agent} failed ({type(error).__name__}). Treat its area as a gap.")
        update = getattr(result, "update", None) or {}
        if path not in (update.get("files") or {}) and path not in files:
            return answer(f"No findings were saved by the {agent}, so nothing it says can be used. You may call it again as your follow-up.")
        return result

    @staticmethod
    def _followups(rounds: list[list[str]]) -> int:
        """A round in which any specialist was called again is a follow-up round."""
        return sum(any(a in earlier for a in names for earlier in rounds[:i]) for i, names in enumerate(rounds))

    @staticmethod
    def _history(messages, call_id: str) -> tuple[list[list[str]], list[str]]:
        """The specialists that ran in each earlier step, and those called before this one in the current step."""
        refused = {m.tool_call_id for m in messages if isinstance(m, ToolMessage) and m.text.startswith(REFUSED)}
        rounds, now = [], []
        for message in messages:
            if not isinstance(message, AIMessage):
                continue
            tasks = [c for c in message.tool_calls if c["name"] == "task"]
            ids = [c["id"] for c in tasks]
            if call_id in ids:
                now = [c["args"].get("subagent_type") for c in tasks[: ids.index(call_id)]]
            elif names := [c["args"].get("subagent_type") for c in tasks if c["id"] not in refused]:
                rounds.append(names)
        return rounds, now
