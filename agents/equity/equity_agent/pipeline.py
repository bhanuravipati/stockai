"""One research run: documents, specialists, verification, report. Everything it makes is kept in the run's own folder."""
import json
import threading
import time
from collections.abc import Callable
from dataclasses import asdict
from datetime import datetime
from pathlib import Path

from langchain_core.callbacks import UsageMetadataCallbackHandler

from .agents.compiler import STANCE, add_sources, compile_report, score_findings, to_markdown
from .agents.limits import Limits, Progress
from .agents.orchestrator import SKILLS, build_equity_research_agent
from .agents.verifier import Verifier, build_critic, precheck, verify
from .ingestion.cache import FetchCache
from .ingestion.ingest import ingest
from .ingestion.manifest import Manifest, currency_note
from .ingestion.yahoo import CompanyRef
from .scoring import outside_drivers
from .schemas.plan import ResearchPlan
from .schemas.score import Rating
from .schemas.report import FinalEquityReport, VerificationResult
from .tools.calc_tools import CalcEntry, CalcLedger
from .tools.save_tools import PLAN_PATH, findings_path


class WrongDocuments(ValueError):
    """The documents given belong to another company."""


class Workspace:
    """Keeps what the agents save on disk as they save it, so a run that stops early loses nothing."""

    def __init__(self, folder: Path) -> None:
        self.folder, self.files, self._lock = folder, {}, threading.Lock()

    def keep(self, path: str, content: str) -> None:
        with self._lock:
            self.files[path] = content
            file = self.folder / path.removeprefix("/")
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(content, encoding="utf8")


def _usage(handler: UsageMetadataCallbackHandler, seconds: float) -> dict[str, float]:
    counts = list(handler.usage_metadata.values())
    return {
        "input_tokens": sum(u.get("input_tokens", 0) for u in counts),
        "cached_input_tokens": sum((u.get("input_token_details") or {}).get("cache_read", 0) or 0 for u in counts),
        "output_tokens": sum(u.get("output_tokens", 0) for u in counts),
        "seconds": round(seconds, 1),
    }


def _new_folder(runs: Path, symbol: str) -> Path:
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    for n in range(100):
        folder = Path(runs) / symbol / (stamp if n == 0 else f"{stamp}-{n}")
        try:
            folder.mkdir(parents=True)
            return folder
        except FileExistsError:
            continue
    raise RuntimeError("could not create a folder for this run")


def _research(model, docs, manifest, ledger, limits, started, progress, keep, usage, workspace, notes, folder) -> None:
    """Runs the lead and the specialists. What they find goes to `keep`."""
    try:
        agent = build_equity_research_agent(
            model, docs, SKILLS, manifest, ledger, limits, started + limits.run_seconds, progress, precheck(manifest, docs, ledger), keep
        )
        task = f"Research {manifest.company_name} ({manifest.exchange}: {manifest.symbol})."
        agent.invoke({"messages": [{"role": "user", "content": task}]}, {"callbacks": [usage]})
    except Exception as error:
        # With the plan and the fundamentals saved there is enough for a partial report, and it is already paid for.
        if not {PLAN_PATH, findings_path("fundamentals")} <= set(workspace.files):
            raise
        notes.append(f"The research stopped early ({type(error).__name__}), so some questions were not followed up.")
    finally:
        (folder / "ledger.json").write_text(json.dumps([asdict(e) for e in ledger.entries], indent=1), encoding="utf8")


def run_pipeline(
    company: CompanyRef,
    model,
    server,
    runs: Path,
    limits: Limits = Limits(),
    progress: Progress = lambda step, state: None,
    *,
    docs: Path | None = None,
    documents: Path | None = None,
    cache: FetchCache | None = None,
    findings: Path | None = None,
    model_name: str = "",
) -> FinalEquityReport:
    """`docs` is an already ingested folder to reuse. Otherwise `documents` holds the user's files, `server` gives the data.

    `findings` is the folder of an earlier run: its research is checked and written up again, without paying for it twice.
    """
    started = time.monotonic()
    if docs is not None:
        manifest = Manifest.load(docs)
        if (manifest.symbol, manifest.exchange) != (company.symbol, company.exchange):
            raise WrongDocuments(f"these documents are about {manifest.exchange}: {manifest.symbol}, not {company.exchange}: {company.symbol}")
    folder = _new_folder(runs, company.symbol)

    progress("documents", "working")
    if docs is None:
        docs = folder / "docs"
        manifest = ingest(company, documents, docs, server, cache)
    progress("documents", "done")

    ledger, usage, workspace = CalcLedger(), UsageMetadataCallbackHandler(), Workspace(folder)
    planned = threading.Event()

    def keep(path: str, content: str) -> None:
        workspace.keep(path, content)
        if path == PLAN_PATH and not planned.is_set():
            planned.set()
            progress("plan", "done")

    notes: list[str] = []
    progress("plan", "working")
    if findings is not None:
        for entry in json.loads((Path(findings) / "ledger.json").read_text(encoding="utf8")):
            ledger.add(CalcEntry(**entry))
        for file in sorted((Path(findings) / "workspace").rglob("*.json")):
            keep(f"/{file.relative_to(findings).as_posix()}", file.read_text(encoding="utf8"))
        (folder / "ledger.json").write_text(json.dumps([asdict(e) for e in ledger.entries], indent=1), encoding="utf8")
    else:
        _research(model, docs, manifest, ledger, limits, started, progress, keep, usage, workspace, notes, folder)

    if PLAN_PATH not in workspace.files:
        raise RuntimeError("The research ended without a plan.")
    plan = ResearchPlan.saved(workspace.files[PLAN_PATH])

    progress("verify", "working")
    result, verified = verify(workspace.files, manifest, docs, ledger, build_critic(model, [usage], currency_note(manifest)))
    if notes and result.status == "verified":
        result.status = "partial"
    verification = folder / "verification.json"
    verification.write_text(result.model_dump_json(indent=1), encoding="utf8")
    progress("verify", "done")

    progress("report", "working")
    report = compile_report(verified, result, plan, manifest, model, Verifier(manifest, docs, ledger), notes, model_name, [usage])
    report = report.model_copy(update={"usage": _usage(usage, time.monotonic() - started)})
    verification.write_text(result.model_dump_json(indent=1), encoding="utf8")  # now with the reviewer's verdicts
    (folder / "report.json").write_text(json.dumps(report.to_wire(), ensure_ascii=False, indent=1), encoding="utf8")
    (folder / "report.md").write_text(to_markdown(report), encoding="utf8")
    progress("report", "done")
    return report


def _ratings(report: FinalEquityReport) -> dict[str, Rating]:
    topics = {"management": "management", "products": "products", "growth": "outlook"}
    return {
        topics[c.id]: Rating(rating=s.points // 25 + 1, reason=s.compared_with, citations=s.citations)
        for c in (report.score.categories if report.score else []) for s in c.signals if s.by == "ai"
    }


def score_saved(folder: Path, docs: Path) -> FinalEquityReport:
    """A saved run's report with a fresh score. No model is used, so ratings already in it are kept and none are added."""
    folder = Path(folder)
    report = FinalEquityReport.from_wire(json.loads((folder / "report.json").read_text(encoding="utf8")))
    manifest = Manifest.load(docs)
    if (manifest.symbol, manifest.exchange) != (report.symbol, report.exchange):
        raise WrongDocuments(f"these documents are about {manifest.exchange}: {manifest.symbol}, not {report.exchange}: {report.symbol}")
    plan = ResearchPlan.saved((folder / "workspace" / "plan.json").read_text(encoding="utf8"))
    result = VerificationResult.model_validate_json((folder / "verification.json").read_text(encoding="utf8"))
    industry = report.industry_outlook.drivers if report.industry_outlook else []
    score = score_findings(outside_drivers(report.drivers, industry), result, plan, manifest, Verifier(manifest, docs, CalcLedger()), _ratings(report))
    stance = STANCE.get(score.band, report.stance)
    return add_sources(report.model_copy(update={"score": score, "stance": stance}), manifest)
