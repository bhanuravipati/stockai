"""The only ways an agent can write. The arguments are the schema, so nothing malformed is ever saved."""
from collections.abc import Callable, Sequence

from langchain_core.tools import BaseTool, StructuredTool
from pydantic import ValidationError

from ..schemas.findings import FINDINGS, Findings
from ..schemas.plan import ResearchPlan

PLAN_PATH = "/workspace/plan.json"
MAX_PROBLEMS = 15


def findings_path(domain: str) -> str:
    return f"/workspace/findings/{domain}.json"


def _reason(error: ValidationError) -> str:
    """Returned to the model in place of raising, which would end the whole run."""
    problems = [f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in error.errors()]
    return "Error: nothing was saved. Correct this and save again:\n" + "\n".join(problems[:MAX_PROBLEMS])


def save_findings_tool(domain: str, backend, check: Callable[[Findings], list[str]] = lambda _: []) -> BaseTool:
    """`check` lists figures and citations that would fail verification, while the agent can still correct them."""
    schema = FINDINGS[domain]

    def save_findings(**fields) -> str:
        findings = schema(**fields)
        backend.write(findings_path(domain), findings.model_dump_json(indent=1))
        saved = f"Saved to {findings_path(domain)}."
        if problems := check(findings):
            listed = "\n".join(f"- {p}" for p in problems[:MAX_PROBLEMS])
            return f"{saved} These will be removed as unverified unless you correct them and save again:\n{listed}"
        return f"{saved} Now return the SubAgentPointer."

    return StructuredTool.from_function(
        save_findings,
        description=f"Saves your complete {domain} findings. Saving again replaces them, so always send everything.",
        args_schema=schema,
        handle_validation_error=_reason,
    )


def save_plan_tool(backend, symbol: str, peers: Sequence[str]) -> BaseTool:
    def save_plan(**fields) -> str:
        plan = ResearchPlan(**fields)
        if plan.symbol != symbol:
            return f"Error: this research is about {symbol}, not {plan.symbol}."
        if unknown := [p for p in plan.peers if p not in peers]:
            return f"Error: {', '.join(unknown)} did not come from get_sector_peers. Choose from: {', '.join(peers) or 'none; leave peers empty'}."
        backend.write(PLAN_PATH, plan.model_dump_json(indent=1))
        return f"Saved to {PLAN_PATH}. Now delegate to the three specialists."

    return StructuredTool.from_function(
        save_plan,
        description="Saves the typed research plan. Do this before delegating.",
        args_schema=ResearchPlan,
        handle_validation_error=_reason,
    )
