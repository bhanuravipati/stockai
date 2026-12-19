"""The four specialists: what each may read, which tools it has, and how it must finish."""
import re
from collections.abc import Callable
from pathlib import Path

from deepagents import FilesystemPermission, SubAgent
from deepagents.middleware.filesystem import FilesystemMiddleware
from langchain.agents.middleware import ModelCallLimitMiddleware
from langchain.agents.structured_output import ToolStrategy
from langchain_core.tools import BaseTool

from ..ingestion.manifest import Manifest, currency_note
from ..schemas.findings import Findings, SubAgentPointer
from ..tools.access import FOLDERS
from ..tools.calc_tools import CalcLedger, calc_tools
from ..tools.reading import make_reading_tools
from ..tools.save_tools import PLAN_PATH, Keep, Rounds, findings_path, save_findings_tool
from .limits import Deadline, Limits, MarkUntrusted, NewRound, Progress, ReportProgress, WrapUp

DOMAIN = {"fundamental-analyst": "fundamentals", "macro-analyst": "macro", "industry-analyst": "industry", "transcript-analyst": "sentiment"}
DESCRIPTION = {
    "fundamental-analyst": "Analyses financial statements, the metrics that matter in the sector, peers and valuation, with a calculator.",
    "macro-analyst": "Analyses the whole economy: interest rates, inflation, the rupee, commodity prices and government policy, and how they reach this company.",
    "industry-analyst": "Analyses the company's industry: demand and the cycle, its regulation, competition and how similar companies are doing.",
    "transcript-analyst": "Analyses what management says: earnings calls, guidance, presentations, tone and news.",
}
READING = {
    "fundamental-analyst": ("get_manifest_summary", "read_financial_table", "read_company_history", "search_filing_sections"),
    "macro-analyst": ("get_manifest_summary", "fetch_macro_indicators", "search_filing_sections"),
    "industry-analyst": ("get_manifest_summary", "read_industry_pages", "read_peer_comparison", "search_filing_sections"),
    "transcript-analyst": ("get_manifest_summary", "search_transcript_sections", "search_filing_sections"),
}
PROMPT = """You are the {role} on an equity research team, working on {company} ({exchange}: {symbol}). Today is {today}.

{skill}

{currency}

## What every analyst must know

- Under /docs you have these folders and no others. You can open: {folders}. The rest belongs to other analysts. Never try to open it, and never mention it in `gaps`: a gap is something the company's documents and data do not say.
- A table row reads `label | Q2 FY27: 11.93 | Q2 FY26: 12.66`. Take each figure's period from the name beside it, never from its place in the row. Where a page says its headings are unclear, state no period for its figures.
- `file_path` is the path alone, such as `/docs/news/a.md`; the section goes in `section_id`.
- `excerpt` is one short piece copied exactly, without joining pieces from different lines. If a claim needs two places, give two citations.
- Every figure in a claim must be in a section that claim cites, or be one of your own saved metrics, with the same period. Do not write a growth rate or ratio you did not save as a metric.
- `basis` is what the page itself says. If the page does not say whether its accounts are standalone or consolidated, use `not_stated`. Do not guess, in `basis` or in words: do not write standalone or consolidated in a name or claim unless the page says it.
- The reader sees `gaps`. List at most six, each one short sentence an investor would understand about a fact that matters and is not known. No file names, tools, field names or remarks about your own work.
- Keep each claim to one or two short sentences. If one figure in it is wrong, the whole claim is removed.

Limits: you have {steps} steps, and one step can make several tool calls at once, so batch them. After step {wrap_up} you can only save."""


def read_rules(agent: str) -> list[FilesystemPermission]:
    """Allowed reads first, because the first match wins; then everything else is denied, including every write."""
    paths = ["/docs/manifest.json", PLAN_PATH]
    if agent == "orchestrator":
        paths += ["/skills/orchestrator/**", "/workspace/findings/**"]
    else:
        paths += [findings_path(DOMAIN[agent]), *(p for f in FOLDERS[agent] for p in (f"/docs/{f}", f"/docs/{f}/**"))]
    return [
        FilesystemPermission(operations=["read"], paths=paths),
        FilesystemPermission(operations=["read", "write"], paths=["/", "/**"], mode="deny"),
    ]


def file_tools(backend, agent: str) -> FilesystemMiddleware:
    """The built-in file tools without the ones that write, delete or run commands."""
    return FilesystemMiddleware(backend=backend, tools=["ls", "read_file", "glob", "grep"], permissions=read_rules(agent))


def skill_text(skills_root: Path, agent: str) -> str:
    text = (Path(skills_root) / "specialists" / agent / "SKILL.md").read_text(encoding="utf8")
    return re.sub(r"\A---\n.*?\n---\n", "", text, flags=re.S).strip()


def build_subagents(
    docs_root: Path,
    skills_root: Path,
    manifest: Manifest,
    ledger: CalcLedger,
    backend,
    limits: Limits,
    deadline: float,
    progress: Progress,
    check: Callable[[Findings], list[str]] = lambda _: [],
    keep: Keep = lambda path, content: None,
) -> list[SubAgent]:
    def tools(agent: str) -> list[BaseTool]:
        reading = make_reading_tools(docs_root, manifest, FOLDERS[agent])
        mine = [reading[name] for name in READING[agent]]
        if agent == "fundamental-analyst":
            mine += calc_tools(ledger)
        return [*mine, save_findings_tool(DOMAIN[agent], backend, check, keep, rounds[agent])]

    rounds = {agent: Rounds() for agent in DOMAIN}

    return [
        {
            "name": agent,
            "description": DESCRIPTION[agent],
            "system_prompt": PROMPT.format(
                role=agent.replace("-", " "),
                company=manifest.company_name,
                exchange=manifest.exchange,
                symbol=manifest.symbol,
                today=manifest.as_of,
                skill=skill_text(skills_root, agent),
                currency=currency_note(manifest),
                folders=", ".join(FOLDERS[agent]),
                steps=limits.max_steps,
                wrap_up=limits.wrap_up_at,
            ),
            "tools": tools(agent),
            "permissions": read_rules(agent),
            "middleware": [
                file_tools(backend, agent),
                ReportProgress(domain, progress),
                NewRound(rounds[agent]),
                Deadline(deadline),
                WrapUp(limits.wrap_up_at),
                MarkUntrusted(),
                # "end", not "error": an error here would discard this specialist's saved work.
                ModelCallLimitMiddleware(run_limit=limits.max_steps, exit_behavior="end"),
            ],
            "response_format": ToolStrategy(SubAgentPointer),
        }
        for agent, domain in DOMAIN.items()
    ]
