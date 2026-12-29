import json
import re
import time
from pathlib import Path

import pytest

from equity_agent.agents.limits import Limits, RunTimedOut
from equity_agent.agents.orchestrator import SKILLS, build_equity_research_agent
from equity_agent.tools.calc_tools import CalcLedger
from scripted import CITE, ScriptedModel, calls, findings, lead, pointer, results, specialist, specialists, task

ROOT = Path(__file__).parents[1]


@pytest.fixture
def run(ingested):
    """run(scripts) → (final state, model). The lead delegates to all four unless told otherwise."""

    def go(limits=Limits(), seconds=60, symbol="MUTHOOTFIN", orchestrator=None, then=(), check=lambda _: [], **roles):
        got = ingested(symbol)
        model = ScriptedModel(scripts={"orchestrator": orchestrator or lead(symbol, then=then), **specialists(**roles)})
        agent = build_equity_research_agent(model, got.docs, SKILLS, got.manifest, CalcLedger(), limits, time.monotonic() + seconds, lambda step, state: None, check)
        return agent.invoke({"messages": [{"role": "user", "content": "Research it."}]}), model

    return go


def saved(state, domain):
    file = state["files"].get(f"/workspace/findings/{domain}.json")
    return json.loads(file["content"]) if file else None


def trying(domain, *attempts):
    """A specialist that makes these calls in its first turn, then saves and points."""
    finish = specialist(domain)
    return lambda messages, turn: list(attempts) if turn == 0 else finish(messages, turn)


def answers(model, role, turn=1):
    return [m.text for m in results(model.seen[role][turn])]


def test_specialist_saves_findings_and_returns_pointer(run):
    state, _ = run()
    assert saved(state, "fundamentals")["domain"] == "fundamentals"
    replies = [m for m in results(state["messages"]) if m.name == "task"]
    assert [json.loads(m.text)["output_path"] for m in replies] == [f"/workspace/findings/{d}.json" for d in ("fundamentals", "macro", "industry", "sentiment")]


def test_a_specialist_that_saved_nothing_is_reported(run):
    state, _ = run(macro=lambda messages, turn: pointer("macro"))
    reply = [m.text for m in results(state["messages"]) if m.name == "task"][1]
    assert "No findings were saved" in reply and "output_path" not in reply


def read(path):
    return calls(("read_file", {"file_path": path}))[0]


def test_specialists_read_only_their_own_folders(run):
    _, model = run(
        fundamentals=trying("fundamentals", read("/docs/statements/annual_income.json"), read("/docs/macro/market_series.json")),
        macro=trying("macro", read("/docs/macro/market_series.json"), read("/docs/statements/annual_income.json")),
    )
    mine, other = answers(model, "fundamentals")
    assert "netIncome" in mine and "permission denied" in other
    mine, other = answers(model, "macro")
    assert "usd_inr" in mine and "permission denied" in other


def test_every_agent_is_told_which_folders_exist_for_whom(run):
    _, model = run()
    macro, lead_prompt = (model.seen[r][0][0].text for r in ("macro", "orchestrator"))
    assert "You can open: macro, news, management." in macro
    assert "macro-analyst can open: macro, news, management." in lead_prompt
    assert "transcript-analyst can open: transcripts, presentations" in lead_prompt


def test_orchestrator_cannot_read_a_filing(run):
    _, model = run(then=[calls(("read_file", {"file_path": "/docs/statements/annual_income.json"}))])
    assert "permission denied" in answers(model, "orchestrator", 3)[-1]


def test_specialist_cannot_read_another_findings_file(run):
    reads = [read("/workspace/plan.json"), read("/workspace/findings/fundamentals.json"), read("/workspace/findings/macro.json")]
    _, model = run(then=[task("macro")], macro=lambda m, t: reads if t == 2 else specialist("macro")(m, t))
    plan, others, own = answers(model, "macro", 3)
    assert "classification" in plan and "permission denied" in others and "A macro claim" in own


def test_grep_and_glob_respect_read_rules(run):
    _, model = run(macro=trying("macro", *calls(("grep", {"pattern": "netIncome"}), ("glob", {"pattern": "/docs/**/*.json"}), ("grep", {"pattern": "usd_inr", "path": "/docs/macro"}))))
    grep, glob, own = answers(model, "macro")
    assert "/docs/statements" not in grep and "/docs/statements" not in glob
    assert "/docs/macro/market_series.json" in own


@pytest.mark.parametrize("name, args", [
    ("write_file", {"file_path": "/workspace/findings/fundamentals.json", "content": "x"}),
    ("edit_file", {"file_path": "/workspace/plan.json", "old_string": "a", "new_string": "b"}),
    ("delete", {"file_path": "/workspace/plan.json"}),
    ("execute", {"command": "ls"}),
])
def test_generic_writes_and_commands_do_not_exist(run, name, args):
    state, model = run(macro=trying("macro", *calls((name, args))))
    assert "not a valid tool" in answers(model, "macro")[0]
    assert not any(name in offered for offered in model.offered["macro"] + model.offered["orchestrator"])
    assert "classification" in state["files"]["/workspace/plan.json"]["content"]


def test_each_agent_has_only_its_own_tools(run):
    _, model = run()
    tools = {role: {t for offered in turns for t in offered} for role, turns in model.offered.items()}
    assert {"read_financial_table", "read_company_history", "compute_cagr"} <= tools["fundamentals"]
    assert "task" not in tools["fundamentals"] | tools["macro"] | tools["sentiment"]
    assert {"read_peer_comparison", "read_industry_pages"} <= tools["industry"] and "fetch_macro_indicators" not in tools["industry"]
    for role in ("orchestrator", "macro", "industry", "sentiment"):
        assert not {t for t in tools[role] if t.startswith(("compute_", "read_financial", "read_company"))}
    assert not {"search_filing_sections", "save_findings"} & tools["orchestrator"]


def test_files_read_directly_are_marked_untrusted(run):
    _, model = run(macro=trying("macro", read("/docs/macro/market_series.json")))
    assert answers(model, "macro")[0].startswith("<untrusted-web-page")


def looping(domain):
    return lambda messages, turn: calls(("get_manifest_summary", {}))


def test_wrap_up_leaves_only_the_save_tool(run):
    _, model = run(limits=Limits(max_steps=6, wrap_up_at=3), macro=looping("macro"))
    offered = [set(o) - {"SubAgentPointer"} for o in model.offered["macro"]]
    assert "search_filing_sections" in offered[2]
    assert offered[3:] == [{"save_findings"}] * 3
    last = model.seen["macro"][-1]
    assert "save_findings" in last[-1].text and "Muthoot Finance Limited" in last[-1].text  # what it had read is still there


def test_a_late_save_still_ends_in_a_pointer(run):
    def late(messages, turn):
        if turn < 3:
            return calls(("get_manifest_summary", {}))
        return pointer("macro") if "Your findings are saved" in messages[-1].text else calls(("save_findings", findings("macro", CITE)))
    state, _ = run(limits=Limits(max_steps=6, wrap_up_at=3), macro=late)
    assert saved(state, "macro")


def test_a_late_save_can_be_corrected_once(run):
    def play(messages, turn):
        return calls(("get_manifest_summary", {})) if turn < 12 else calls(("save_findings", findings("macro", CITE)))
    _, model = run(macro=play, check=lambda found: ["wrong figure"] if found.domain == "macro" else [])
    asked = [model.seen["macro"][turn][-1].text for turn in (13, 14)]
    assert "wrong figure" in asked[0] and "correct" in asked[0].rsplit("\n\n", 1)[1]
    assert "Return the SubAgentPointer now" in asked[1]


def test_step_limit_in_one_agent_keeps_the_other(run):
    state, model = run(limits=Limits(max_steps=5, wrap_up_at=3), macro=looping("macro"))
    assert len(model.seen["macro"]) == 5
    assert saved(state, "fundamentals") and saved(state, "sentiment") and not saved(state, "macro")


def test_a_crash_in_one_agent_keeps_the_others(run):
    def crash(messages, turn):
        raise ConnectionError("secret detail")
    state, _ = run(macro=crash)
    assert saved(state, "fundamentals") and not saved(state, "macro")
    assert "secret detail" not in [m.text for m in results(state["messages"])][2]


def test_deadline_raises(run):
    with pytest.raises(RunTimedOut):
        run(seconds=-1)


def test_deadline_inside_a_specialist_ends_the_run(run):
    def slow(messages, turn):
        time.sleep(1.5)
        return calls(("get_manifest_summary", {}))
    with pytest.raises(RunTimedOut):
        run(seconds=1, macro=slow)


def test_skill_names_match_folders():
    found = sorted(SKILLS.rglob("SKILL.md"))
    assert {f.parent.name for f in found} == {"orchestrator-banking", "orchestrator-general", "fundamental-analyst", "macro-analyst", "industry-analyst", "transcript-analyst"}
    for file in found:
        assert re.search(r"^name: (.+)$", file.read_text(encoding="utf8"), re.M).group(1) == file.parent.name


def test_every_reference_named_in_a_skill_exists():
    general = SKILLS / "orchestrator" / "orchestrator-general"
    named = set(re.findall(r"references/([a-z-]+\.md)", (general / "SKILL.md").read_text(encoding="utf8")))
    assert named == {f.name for f in (general / "references").iterdir()} and len(named) == 10


def test_no_company_is_named_in_code_skills_or_prompts():
    names = r"muthoot|infosys|\binfy\b|swiggy|embassy|\blici?\b|hdfc|icici|\btcs\b|reliance|vodafone|kotak|bajaj"
    files = [*(ROOT / "equity_agent").rglob("*.py"), *SKILLS.rglob("*.md")]
    assert len(files) > 25
    assert [(f.name, m.group()) for f in files if (m := re.search(names, f.read_text(encoding="utf8"), re.I))] == []
