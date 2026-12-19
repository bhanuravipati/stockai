"""A model that plays every role from a script, told apart by its system prompt. No test calls a real one."""
import threading

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult

ROLES = {"fundamental analyst": "fundamentals", "macro analyst": "macro", "transcript analyst": "sentiment"}


def calls(*pairs):
    """calls(("tool", {...}), ...) → one reply making those calls at once."""
    return [{"name": name, "args": args} for name, args in pairs]


def results(messages):
    return [m for m in messages if isinstance(m, ToolMessage)]


class ScriptedModel(BaseChatModel):
    """scripts: {role: function(messages, turn) → list of calls, or text}. `turn` counts this role's earlier replies."""

    scripts: dict
    seen: dict = {}
    offered: dict = {}

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.seen, self.offered = {}, {}
        self._lock, self._n = threading.Lock(), 0

    _lock: object = None
    _n: int = 0

    @property
    def _llm_type(self):
        return "scripted"

    def bind_tools(self, tools, **kwargs):
        names = [t["function"]["name"] if isinstance(t, dict) and "function" in t else getattr(t, "name", None) or t.get("name") for t in tools]
        return self.bind(offered_tools=names)

    def _generate(self, messages, stop=None, run_manager=None, offered_tools=(), **kwargs):
        system = messages[0].text
        role = next((r for words, r in ROLES.items() if f"You are the {words}" in system), "orchestrator")
        with self._lock:
            turn = len(self.seen.setdefault(role, []))
            self.seen[role].append(messages)
            self.offered.setdefault(role, []).append(list(offered_tools))
            self._n += 1
            number = self._n
        reply = self.scripts[role](messages, turn)
        if isinstance(reply, str):
            message = AIMessage(content=reply)
        else:
            message = AIMessage(content="", tool_calls=[{**c, "id": f"c{number}-{i}"} for i, c in enumerate(reply)])
        return ChatResult(generations=[ChatGeneration(message=message)])


def pointer(domain, flags=()):
    return calls(("SubAgentPointer", {
        "domain": domain, "output_path": f"/workspace/findings/{domain}.json", "executive_summary": ["Steady."],
        "key_metrics": {}, "anomaly_flags": list(flags), "confidence": "medium",
    }))


def findings(domain, cite, **extra):
    base = {
        "company": "x", "as_of": "2026-12-19", "stance": "neutral", "confidence": "low",
        "claims": [{"text": f"A {domain} claim", "citations": [cite]}],
    }
    if domain == "sentiment":
        base |= {"tone": "steady", "tone_shift": "unknown"}
    return {**base, **extra}


CITE = {"file_path": "/docs/ratios/price_performance.json", "section_id": "return1Y", "excerpt": "1"}


def specialist(domain, cite=CITE, flags=()):
    """Saves, then points."""
    def play(messages, turn):
        done = results(messages)
        if done and done[-1].name == "save_findings" and done[-1].text.startswith("Saved"):
            return pointer(domain, flags)
        return calls(("save_findings", findings(domain, cite)))
    return play


def specialists(**replaced):
    return {d: replaced.get(d) or specialist(d) for d in ("fundamentals", "macro", "sentiment")}


NAMES = {"fundamentals": "fundamental-analyst", "macro": "macro-analyst", "sentiment": "transcript-analyst"}


def task(*domains, text="Answer your questions."):
    return calls(*(("task", {"description": text, "subagent_type": NAMES.get(d, d)}) for d in domains))


def plan(symbol, peers=(), **extra):
    return calls(("save_plan", {
        "symbol": symbol, "metrics": ["ROE"], "peers": list(peers),
        "classification": {"sector": "s", "industry": "i", "company_type": "general", "family": "other", "reason": "r"},
        "questions": {"fundamentals": ["a"], "macro": ["b"], "sentiment": ["c"]}, **extra,
    }))


def lead(symbol, peers=(), then=()):
    """Plans, delegates to all three, then plays `then`, then finishes."""
    steps = [plan(symbol, peers), task("fundamentals", "macro", "sentiment"), *then]
    return lambda messages, turn: steps[turn] if turn < len(steps) else "done"
