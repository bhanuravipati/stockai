"""What the agents are doing right now, for the log on the run page: every line is something that really happened."""
from collections.abc import Callable
from contextlib import contextmanager
from contextvars import ContextVar
from urllib.parse import urlsplit

from langchain_core.callbacks import BaseCallbackHandler

LONGEST = 200
Progress = Callable[[dict], None]
_now: ContextVar[tuple[str | None, str, Progress] | None] = ContextVar("picks_activity", default=None)


def log_line(company: str | None, step: str, kind: str, text: str) -> dict:
    text = " ".join(str(text).split())
    return {"company": company, "step": step, "log": {"kind": kind, "text": text if len(text) <= LONGEST else text[: LONGEST - 1] + "…"}}


@contextmanager
def about(company: str | None, step: str, progress: Progress):
    """Listeners made inside belong to this company and step."""
    token = _now.set((company, step, progress))
    try:
        yield
    finally:
        _now.reset(token)


def listeners() -> list[BaseCallbackHandler]:
    """None when nobody is watching, such as in an evaluation."""
    now = _now.get()
    return [_Listener(*now)] if now else []


def _site(url) -> str:
    return (urlsplit(str(url)).hostname or "a web page").removeprefix("www.")


# Tools not named here are the agents' own housekeeping.
_TOOLS: dict[str, Callable[[dict], tuple[str, str]]] = {
    "web_search": lambda i: ("search", f"Searching the web: {i.get('query', '')}"),
    "fetch_page": lambda i: ("read", f"Reading {_site(i.get('url'))}"),
    "ask_page": lambda i: ("read", f"Reading {_site(i.get('url'))}: {i.get('question', '')}"),
    "ask_documents": lambda i: ("ask", f"Asking the documents: {i.get('question', '')}"),
    "open_page": lambda i: ("read", "Reading a whole page of a document"),
    "task": lambda i: ("note", f"Handing work to the {str(i.get('subagent_type', 'analyst')).replace('-', ' ').replace('_', ' ')}"),
    "save_plan": lambda i: ("note", "Research plan saved"),
    "save_findings": lambda i: ("note", "An analyst saved its findings"),
}


class _Listener(BaseCallbackHandler):
    """Only watches: an error in here is reported by the library and never stops the research."""

    def __init__(self, company: str | None, step: str, progress: Progress) -> None:
        self.company, self.step, self.progress = company, step, progress

    def _say(self, kind: str, text: str) -> None:
        self.progress(log_line(self.company, self.step, kind, text))

    def on_tool_start(self, serialized, input_str, *, inputs=None, **kwargs):
        if tell := _TOOLS.get((serialized or {}).get("name") or kwargs.get("name") or ""):
            self._say(*tell(inputs or {}))

    def on_llm_end(self, response, **kwargs):
        used = getattr(getattr(response.generations[0][0], "message", None), "usage_metadata", None) if response.generations and response.generations[0] else None
        if used:
            self._say("ai", f"AI answered: {used['input_tokens']:,} tokens read, {used['output_tokens']:,} written")


def _many(count: int, one: str, more: str) -> str:
    return f"{count} {one if count == 1 else more}"


def summary(step: str, result: dict) -> list[str]:
    """What a finished step came to. Sample steps did no research, so they have nothing to say."""
    if step == "documents":
        return [
            "Read " + ", ".join(filter(None, [d["title"], d.get("period"), _many(d["pages"], "page", "pages") if d.get("pages") else ""])) if d["status"] == "used" else f"Could not use {d['title']}: {d['reason']}"
            for d in result["documents"]
        ]
    if "usage" not in result:
        return []
    if step == "team":
        scored = sum(a["score"] is not None for a in result["answers"])
        return [f"{scored} of {len(result['answers'])} questions answered, {_many(len(result['redFlags']), 'red flag', 'red flags')} raised"]
    if step == "challenge":
        return [f"{_many(len(result['objections']), 'point', 'points')} made against the company"]
    if step == "check":
        return [f"{_many(result['removedByReview'], 'claim', 'claims')} removed because a page did not back it up"]
    return []
