"""One company: six steps, each saved to a file, so a restart pays for none of them twice.

Without other steps, every step returns sample data. `steps.Research` holds the real ones.
"""
import json
import os
import random
import shutil
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from .activity import about, log_line, summary
from .contract import CompanyInput, CompanyOutput, RunInput

STEPS = ("documents", "team", "challenge", "check", "write", "value")
SAMPLE_NOTE = "Sample data: no research has run yet."


@dataclass
class Context:
    """What a step may use. Earlier steps' results are read from `folder`."""

    run: RunInput
    company: CompanyInput
    briefs: list[str]  # paths
    folder: Path

    def saved(self, step: str) -> dict:
        return json.loads((self.folder / f"{step}.json").read_text(encoding="utf-8"))


Step = Callable[[Context], dict]

CANNED_STEPS: dict[str, Step] = {
    "documents": lambda context: {"documents": [], "gaps": [SAMPLE_NOTE]},
    "team": lambda context: {
        "answers": [{"questionId": q.id, "score": None, "reason": SAMPLE_NOTE, "sourceIds": []} for q in context.run.questions],
        "redFlags": [],
        "sources": [],
    },
    "challenge": lambda context: {"objections": []},
    "check": lambda context: {"removedByReview": 0},
    "write": lambda context: {
        "story": {
            "headline": None, "whyItCouldWork": None, "caseAgainst": None, "futureGrowth": None,
            "strengths": [], "weaknesses": [], "opportunities": [], "threats": [], "wouldChange": [],
        },
    },
    "value": lambda context: {"valuationNote": None},
}


def beside(path: Path) -> Path:
    """A name no other thread or process is writing to."""
    return path.with_name(f"{path.name}.{uuid.uuid4().hex}.tmp")


def move(temporary: Path, target: Path) -> None:
    """Windows refuses while anyone else has the target open for a moment, so ask again for up to a few seconds."""
    for wait in (0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, None):
        try:
            return os.replace(temporary, target)
        except PermissionError:
            if wait is None:
                temporary.unlink(missing_ok=True)
                raise
            time.sleep(wait * (1 + random.random()))


def write_json(path: Path, data) -> None:
    """Written beside itself and renamed, so a crash cannot leave half a file that looks finished."""
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = beside(path)
    temporary.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    move(temporary, path)


def _copy(source: Path, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = beside(target)
    shutil.copyfile(source, temporary)
    move(temporary, target)


def _sources(folder: Path, result: dict) -> list[dict]:
    """Only the pages something cites. The person's own files have no address to link to."""
    table = folder / "sources.json"
    if not table.exists():
        return []
    cited = {i for part in ("answers", "objections", "redFlags") for item in result[part] for i in item["sourceIds"]}
    saved = json.loads(table.read_text(encoding="utf-8"))["sources"]
    return [{**s, "url": None if s["url"].startswith("file:") else s["url"]} for s in saved if s["id"] in cited]


def _assemble(context: Context) -> CompanyOutput:
    saved = [context.saved(step) for step in STEPS]
    result: dict = {}
    for part in saved:  # the check comes after the team and the challenge, so its versions win
        result |= part
    usage = [part["usage"] for part in saved if "usage" in part]
    return CompanyOutput.model_validate({
        **result,
        "symbol": context.company.symbol,
        "sources": _sources(context.folder, result),
        "gaps": list(dict.fromkeys(gap for part in saved for gap in part.get("gaps", []))),
        "model": next((part["model"] for part in saved if part.get("model")), "sample"),
        "usage": {name: sum(u[name] for u in usage) for name in ("inputTokens", "outputTokens", "searches")},
    })


def research_company(context: Context, steps: dict[str, Step], previous: Path | None, progress: Callable[[dict], None]) -> str:
    """Returns "done" or "failed". One company's trouble never stops the others."""
    symbol = context.company.symbol
    current = "documents"
    try:
        for current in STEPS:
            target = context.folder / f"{current}.json"
            if target.exists():
                continue
            earlier = previous / f"{current}.json" if previous else None
            if earlier and earlier.exists():
                for name in ("sources.json", "documents/pages.json"):  # what the copied steps cite
                    if (previous / name).exists():
                        _copy(previous / name, context.folder / name)
                _copy(earlier, target)
                continue
            progress({"company": symbol, "step": current, "state": "working"})
            with about(symbol, current, progress):
                result = steps[current](context)
            write_json(target, result)
            for text in summary(current, result):
                progress(log_line(symbol, current, "note", text))
            previous = None  # from here on this run has its own pages, which older steps know nothing of
            progress({"company": symbol, "step": current, "state": "done"})
        current = "output"
        write_json(context.folder / "output.json", _assemble(context).model_dump(by_alias=True))
    except Exception as error:  # noqa: BLE001 — recorded for this company; the run goes on
        progress({"company": symbol, "step": "output", "state": "failed", "error": f"{current} failed: {error}"[:300]})
        return "failed"
    progress({"company": symbol, "step": "output", "state": "done"})
    return "done"
