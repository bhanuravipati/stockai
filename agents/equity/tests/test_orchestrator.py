import json
import threading
import time

import pytest

from conftest import COMPANIES
from equity_agent.tools.reading import peer_symbols
from scripted import CITE, calls, findings, lead, plan, results, specialist, task
from test_subagents import run, saved  # noqa: F401  (run is a fixture)


def replies(state):
    return [m.text for m in results(state["messages"]) if m.name == "task"]


def test_plan_is_saved_before_delegation(run):
    steps = [task("macro"), plan("MUTHOOTFIN"), task("macro")]
    state, model = run(orchestrator=lambda m, t: steps[t] if t < 3 else "done")
    assert "save_plan" in replies(state)[0] and "output_path" in replies(state)[1]
    assert len(model.seen["macro"]) == 2  # the refused call never ran, and did not use up the follow-up


def test_specialists_run_in_parallel(run):
    meeting = threading.Barrier(4, timeout=10)

    def together(domain):
        play = specialist(domain)

        def go(messages, turn):
            if turn == 0:
                meeting.wait()  # fails unless all four are running at once
            return play(messages, turn)
        return go
    state, _ = run(**{d: together(d) for d in ("fundamentals", "macro", "industry", "sentiment")})
    assert all("output_path" in r for r in replies(state))


def test_one_followup_round_allowed_second_refused(run):
    state, model = run(then=[task("fundamentals", "macro"), task("fundamentals"), task("sentiment")])
    got = replies(state)
    assert all("output_path" in r for r in got[:6])
    assert all(r.startswith("Refused") for r in got[6:]) and len(got) == 8
    followup = model.seen["fundamentals"][2][-1].text
    assert "/workspace/findings/fundamentals.json" in followup and "follow-up" in followup


def test_the_same_agent_twice_at_once_is_refused(run):
    state, _ = run(orchestrator=lambda m, t: [plan("MUTHOOTFIN"), task("macro", "macro")][t] if t < 2 else "done")
    assert sorted(r.startswith("Refused") for r in replies(state)) == [False, True]


def test_general_purpose_agent_is_unavailable(run):
    state, _ = run(then=[task("general-purpose", "stranger")])
    assert all(r.startswith("Refused") for r in replies(state)[4:])


def test_orchestrator_sees_pointers_not_findings(run):
    _, model = run()
    assert "A macro claim" not in "".join(m.text for m in model.seen["orchestrator"][-1])


def test_orchestrator_sees_only_its_own_skills(run):
    _, model = run()
    system = model.seen["orchestrator"][0][0].text
    assert "orchestrator-banking" in system and "orchestrator-general" in system and "skills/specialists" not in system
    assert "You are the macro analyst" in model.seen["macro"][0][0].text


def test_orchestrator_can_open_a_sector_reference(run):
    path = "/skills/orchestrator/orchestrator-general/references/pharma.md"
    _, model = run(then=[calls(("read_file", {"file_path": path}))])
    assert "approvals" in results(model.seen["orchestrator"][3])[-1].text


def test_plan_peers_must_come_from_peer_tool(run):
    state, _ = run(orchestrator=lambda m, t: plan("MUTHOOTFIN", ["MADEUP.NS"]) if t == 0 else "done")
    assert "MADEUP.NS" in results(state["messages"])[0].text and "/workspace/plan.json" not in state.get("files", {})


@pytest.mark.parametrize("symbol", COMPANIES)
def test_orchestration_completes_for_every_fixture(run, ingested, symbol):
    peers = peer_symbols(ingested(symbol).manifest)[:2]
    look = calls(("get_company_profile", {}), ("get_sector_peers", {}), ("get_manifest_summary", {}))
    script = lead(symbol, peers)
    state, _ = run(symbol=symbol, orchestrator=lambda m, t: look if t == 0 else script(m, t - 1))
    assert all(saved(state, d) for d in ("fundamentals", "macro", "industry", "sentiment"))
    assert json.loads(state["files"]["/workspace/plan.json"]["content"])["peers"] == peers
    assert not any(m.text.startswith("Error") for m in results(state["messages"]))


def test_unknown_sector_still_gets_a_plan(run):
    state, model = run(symbol="EMBASSY", orchestrator=lambda m, t: [calls(("get_company_profile", {})), plan("EMBASSY")][t] if t < 2 else "done")
    assert "not given" in results(state["messages"])[0].text
    assert "/workspace/plan.json" in state["files"]


def test_a_followup_adds_to_the_earlier_findings(run):
    """A specialist asked one narrow question saves only its answer; its first round must survive."""
    first, second = findings("macro", CITE, gaps=["No rate data."]), findings("macro", CITE, gaps=["No gold data."])
    second["claims"] = [{"text": "The answer", "citations": [CITE]}]
    done = specialist("macro")
    def play(messages, turn):
        return {0: calls(("save_findings", first)), 2: calls(("save_findings", second))}.get(turn) or done(messages, turn)
    state, _ = run(macro=play, then=[task("macro")])
    kept = json.loads(state["files"]["/workspace/findings/macro.json"]["content"])
    assert [c["text"] for c in kept["claims"]] == ["The answer", "A macro claim"] and kept["gaps"] == ["No gold data.", "No rate data."]


def test_saving_again_in_one_round_replaces(run):
    wrong = findings("macro", CITE)
    wrong["claims"][0]["text"] = "Wrong"
    done = specialist("macro")
    state, _ = run(macro=lambda m, t: calls(("save_findings", wrong)) if t == 0 else calls(("save_findings", findings("macro", CITE))) if t == 1 else done(m, t))
    assert [c["text"] for c in json.loads(state["files"]["/workspace/findings/macro.json"]["content"])["claims"]] == ["A macro claim"]


def test_analysts_are_told_about_converted_currency(run):
    _, model = run(symbol="INFY")
    assert all("converted from USD" in model.seen[r][0][0].text for r in ("fundamentals", "macro", "sentiment"))
    _, model = run(symbol="LICI")
    assert "converted from" not in model.seen["fundamentals"][0][0].text
