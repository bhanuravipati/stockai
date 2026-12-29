import json
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

from conftest import run_data

from picks_agent.company import CANNED_STEPS, STEPS
from picks_agent.contract import CompanyOutput
from picks_agent.graph import run

FIVE = ("AAA", "BBB", "M&M", "DDD", "EEE")


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def test_five_companies_finish_with_every_step_saved(tmp_path, make_run):
    lines = []
    finished = run(make_run(FIVE), tmp_path, progress=lines.append)
    assert sorted((f["symbol"], f["state"]) for f in finished) == sorted((s, "done") for s in FIVE)
    for symbol in FIVE:
        folder = tmp_path / "run1" / symbol
        for step in STEPS:
            assert (folder / f"{step}.json").exists()
        CompanyOutput.model_validate(read(folder / "output.json"))
        assert {"company": symbol, "step": "output", "state": "done"} in lines
    assert {"step": "briefs", "state": "done"} in lines
    assert not list(tmp_path.rglob("*.tmp"))


def test_no_more_than_three_companies_at_once(tmp_path, make_run):
    lock, now, most = threading.Lock(), set(), []

    def slow(context):
        with lock:
            now.add(context.company.symbol)
            most.append(len(now))
        time.sleep(0.2)
        with lock:
            now.discard(context.company.symbol)
        return CANNED_STEPS["documents"](context)

    run(make_run(FIVE), tmp_path, steps={**CANNED_STEPS, "documents": slow})
    assert max(most) == 3


def test_one_failing_company_does_not_stop_the_others_and_a_retry_repeats_nothing_finished(tmp_path, make_run):
    def breaks(context):
        if context.company.symbol == "BBB":
            raise RuntimeError("the model is away")
        return CANNED_STEPS["check"](context)

    lines = []
    finished = run(make_run(("AAA", "BBB")), tmp_path, steps={**CANNED_STEPS, "check": breaks}, progress=lines.append)
    assert sorted((f["symbol"], f["state"]) for f in finished) == [("AAA", "done"), ("BBB", "failed")]
    failed = [line for line in lines if line["state"] == "failed"]
    assert failed == [{"company": "BBB", "step": "output", "state": "failed", "error": "check failed: the model is away"}]

    called = []
    spies = {name: (lambda context, name=name: called.append(name) or CANNED_STEPS[name](context)) for name in STEPS}
    retry = run(make_run(("BBB",), run_id="run2", previous="run1"), tmp_path, steps=spies)
    assert retry == [{"symbol": "BBB", "state": "done"}]
    assert called == ["check", "write", "value"]


# Runs the graph in its own process, so it can die the way a killed server's child does.
CHILD = """
import json, os, sys
from pathlib import Path
from conftest import run_data
from picks_agent.company import CANNED_STEPS, STEPS
from picks_agent.contract import RunInput
from picks_agent.graph import run

root, crash = Path(sys.argv[1]), sys.argv[2]

def step(name):
    def call(context):
        with open(root / "calls.log", "a") as log:
            log.write(f"{context.company.symbol} {name}\\n")
        if crash == f"{context.company.symbol} {name}":
            os._exit(9)
        return CANNED_STEPS[name](context)
    return call

run(RunInput.model_validate(run_data(("AAA", "BBB", "M&M", "DDD", "EEE"))), root, steps={n: step(n) for n in STEPS})
"""


def child(tmp_path, crash):
    env = {**os.environ, "PYTHONPATH": str(Path(__file__).parent)}
    return subprocess.run([sys.executable, "-c", CHILD, str(tmp_path), crash], env=env, capture_output=True, text=True, timeout=60)


def test_after_the_process_dies_half_way_resuming_repeats_no_finished_step(tmp_path):
    assert child(tmp_path, "M&M challenge").returncode == 9
    saved = {f"{p.parent.name} {p.stem}" for p in (tmp_path / "run1").glob("*/*.json") if p.stem in STEPS}
    assert saved, "the crash came too early to prove anything"
    (tmp_path / "calls.log").write_text("")

    resumed = child(tmp_path, "nothing")
    assert resumed.returncode == 0, resumed.stderr
    again = set((tmp_path / "calls.log").read_text().splitlines())
    assert not again & saved
    assert "M&M challenge" in again
    for symbol in FIVE:
        assert (tmp_path / "run1" / symbol / "output.json").exists()


def test_a_second_process_cannot_work_on_a_run_that_is_still_going(tmp_path, make_run):
    seen = []

    def while_running(context):
        second = child(tmp_path, "nothing")
        seen.append((second.returncode, second.stderr))
        return CANNED_STEPS["documents"](context)

    run(make_run(), tmp_path, steps={**CANNED_STEPS, "documents": while_running})
    assert seen[0][0] != 0 and "already being worked on" in seen[0][1]


def test_the_command_reads_stdin_and_writes_progress_to_stderr(tmp_path):
    env = {**os.environ, "PICKS_RUNS_DIR": str(tmp_path)}
    result = subprocess.run([sys.executable, "-m", "picks_agent"], input=json.dumps(run_data()), env=env, capture_output=True, text=True, timeout=60)
    assert result.returncode == 0, result.stderr
    assert 'PROGRESS {"company": "ABC", "step": "output", "state": "done"}' in result.stderr
    assert json.loads(result.stdout) == [{"symbol": "ABC", "state": "done"}]


def test_the_sample_delay_slows_each_step_so_the_screen_can_be_watched():
    from picks_agent.__main__ import sample_steps

    started = time.monotonic()
    assert sample_steps(0.05)["check"](None) == {"removedByReview": 0}
    assert time.monotonic() - started >= 0.04
    assert sample_steps(0) is CANNED_STEPS
