"""The only ways an agent can write. The arguments are the schema, so nothing malformed is ever saved."""
from collections.abc import Callable, Sequence
from dataclasses import dataclass

from langchain_core.tools import BaseTool, StructuredTool
from pydantic import ValidationError

from ..schemas.findings import CLAIM_FIELDS, FINDINGS, Findings
from ..schemas.plan import ResearchPlan

PLAN_PATH = "/workspace/plan.json"
MAX_PROBLEMS = 15
CORRECT = "will be removed as unverified unless you correct them and save again"
Keep = Callable[[str, str], None]  # also told of everything saved, so it outlives a run that stops early


def findings_path(domain: str) -> str:
    return f"/workspace/findings/{domain}.json"


def _reason(error: ValidationError) -> str:
    """Returned to the model in place of raising, which would end the whole run."""
    problems = [f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in error.errors()]
    return "Error: nothing was saved. Correct this and save again:\n" + "\n".join(problems[:MAX_PROBLEMS])


@dataclass
class Rounds:
    """What one specialist has saved, and what it had saved before its current round."""

    saved: Findings | None = None
    earlier: Findings | None = None


_KEY = {
    "metrics": lambda m: (m.name.lower(), m.period.lower(), m.unit, m.basis, m.entity),
    **{field: lambda c: c.text for field in CLAIM_FIELDS}, "drivers": lambda d: d.name.lower(), "guidance": lambda g: g.statement,
    "assumptions": str.lower, "anomalies": str.lower, "gaps": str.lower,
}


def _added(new: Findings, earlier: Findings) -> Findings:
    """A follow-up answers one narrow question, and must not wipe out the first round."""
    merged = {}
    for field, key in _KEY.items():
        if hasattr(new, field):
            have = {key(x) for x in getattr(new, field)}
            merged[field] = [*getattr(new, field), *(x for x in getattr(earlier, field) if key(x) not in have)]
    return new.model_copy(update=merged)


def save_findings_tool(
    domain: str, backend, check: Callable[[Findings], list[str]] = lambda _: [], keep: Keep = lambda path, content: None,
    rounds: Rounds | None = None,
) -> BaseTool:
    """`check` lists figures and citations that would fail verification, while the agent can still correct them."""
    schema = FINDINGS[domain]
    rounds = rounds or Rounds()

    def save_findings(**fields) -> str:
        findings = schema(**fields)
        rounds.saved = _added(findings, rounds.earlier) if rounds.earlier else findings
        content = rounds.saved.model_dump_json(indent=1)
        backend.write(findings_path(domain), content)
        keep(findings_path(domain), content)
        saved = f"Saved to {findings_path(domain)}."
        if problems := check(findings):
            listed = "\n".join(f"- {p}" for p in problems[:MAX_PROBLEMS])
            return f"{saved} These {CORRECT}:\n{listed}"
        return f"{saved} Now return the SubAgentPointer."

    return StructuredTool.from_function(
        save_findings,
        description=f"Saves your complete {domain} findings. Saving again in the same task replaces them, so send everything.",
        args_schema=schema,
        handle_validation_error=_reason,
    )


def save_plan_tool(backend, symbol: str, peers: Sequence[str], keep: Keep = lambda path, content: None) -> BaseTool:
    def save_plan(**fields) -> str:
        plan = ResearchPlan(**fields)
        if plan.symbol != symbol:
            return f"Error: this research is about {symbol}, not {plan.symbol}."
        if unknown := [p for p in plan.peers if p not in peers]:
            return f"Error: {', '.join(unknown)} did not come from get_sector_peers. Choose from: {', '.join(peers) or 'none; leave peers empty'}."
        content = plan.model_dump_json(indent=1)
        backend.write(PLAN_PATH, content)
        keep(PLAN_PATH, content)
        return f"Saved to {PLAN_PATH}. Now delegate to the specialists."

    return StructuredTool.from_function(
        save_plan,
        description="Saves the typed research plan. Do this before delegating.",
        args_schema=ResearchPlan,
        handle_validation_error=_reason,
    )
