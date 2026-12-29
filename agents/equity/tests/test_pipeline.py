import io
import json
import sys
from contextlib import nullcontext

import pytest

import equity_agent.main as cli
from equity_agent.agents.limits import Limits, RunTimedOut
from equity_agent.ingestion.cache import FetchCache
from equity_agent.pipeline import run_pipeline
from fakes import FakeServer
from conftest import COMPANIES, FIXTURES
from scripted import ScriptedModel, calls, finishers, findings, lead, specialist, specialists

STEPS = ["documents", "plan", "fundamentals", "macro", "industry", "sentiment", "verify", "report"]


def figures(manifest):
    """A real figure from this company's own tables, as the analyst would save it."""
    for doc in manifest.docs:
        for s in doc.sections:
            if doc.kind in ("statement", "ratios", "history", "macro") and s.file_path.endswith(".json"):
                yield doc, s


def evidence(got):
    from equity_agent.schemas.findings import Citation
    for doc, s in figures(got.manifest):
        row = got.manifest.row(Citation(file_path=s.file_path, section_id=s.section_id, excerpt="x"), got.docs)
        period, value = next(((k, v) for k, v in row.values.items() if v), (None, None))
        if value is not None:
            cite = {"file_path": s.file_path, "section_id": s.section_id, "excerpt": f"{period}: {value}"}
            return cite, {"name": row.label, "value": value, "unit": row.unit, "period": period, "formula_used": "reported", "citation": cite, "basis": s.basis or "not_applicable"}
    raise AssertionError("no figure")


@pytest.fixture
def run(ingested, tmp_path):
    """run(symbol, **scripts) → (report or error, progress, the run's folder)."""

    def go(symbol="MUTHOOTFIN", limits=Limits(), orchestrator=None, **scripts):
        got = ingested(symbol)
        cite, figure = evidence(got)
        roles = specialists(**{d: specialist(d, cite) for d in ("macro", "industry", "sentiment")})
        roles["fundamentals"] = saving("fundamentals", findings("fundamentals", cite, metrics=[figure]))
        model = ScriptedModel(scripts={"orchestrator": orchestrator or lead(symbol), **roles, **finishers(), **scripts})
        steps = []
        try:
            made = run_pipeline(got.company, model, None, tmp_path / "runs", limits, lambda step, state: steps.append((step, state)), docs=got.docs)
        except Exception as error:
            made = error
        return made, steps, next((tmp_path / "runs" / symbol).iterdir())

    return go


def saving(domain, content):
    done = specialist(domain)
    return lambda messages, turn: done(messages, turn) if turn else calls(("save_findings", content))


@pytest.mark.parametrize("symbol", COMPANIES)
def test_full_run_on_fixture_with_fake_models(run, symbol):
    made, steps, folder = run(symbol)
    assert made.symbol == symbol and len(made.metrics) == 1 and made.executive_summary
    assert list(dict.fromkeys(s for s, _ in steps)) [:2] == STEPS[:2] and {s for s, _ in steps} == set(STEPS)
    assert all((step, "done") in steps for step in STEPS)
    assert json.loads((folder / "report.json").read_text(encoding="utf8"))["symbol"] == symbol
    for name in ("report.md", "ledger.json", "verification.json", "workspace/plan.json", "workspace/findings/fundamentals.json"):
        assert (folder / name).exists(), name


def test_missing_macro_still_reports(run):
    made, *_ = run(macro=lambda messages, turn: "Nothing to say.")
    assert made.verification_status == "partial" and any("macro" in line for line in made.not_covered)


def test_no_transcript_is_stated_in_the_report(run):
    made, *_ = run()
    assert any("transcript" in line for line in made.not_covered)


def test_no_documents_at_all_still_reports(ingested, tmp_path):
    recorded = json.loads((FIXTURES / "INFY" / "yahoo.json").read_text(encoding="utf8"))
    got = ingested("INFY")
    cite, figure = evidence(got)
    model = ScriptedModel(scripts={
        "orchestrator": lead("INFY"), **specialists(macro=specialist("macro", cite), industry=specialist("industry", cite), sentiment=specialist("sentiment", cite)),
        "fundamentals": saving("fundamentals", findings("fundamentals", cite, metrics=[figure])), **finishers(),
    })
    server = FakeServer({k: ("", s, False) for k, s in recorded["answers"].items()})
    (tmp_path / "empty").mkdir()
    made = run_pipeline(got.company, model, server, tmp_path / "runs", Limits(), lambda *_: None, documents=tmp_path / "empty", cache=FetchCache(tmp_path / "cache"))
    assert made.metrics and any("annual report" in line for line in made.not_covered)


def test_missing_fundamentals_fails_the_run(run):
    made, steps, folder = run(fundamentals=lambda messages, turn: "Nothing to say.")
    assert isinstance(made, Exception) and "fundamental" in str(made).lower()
    assert not (folder / "report.json").exists() and (folder / "workspace/findings/macro.json").exists()


def late(*_):
    raise RunTimedOut("The research took longer than its time limit.")


def test_timeout_keeps_workspace_files(run):
    """Time running out before the basics are done is a failure, but what was found is kept."""
    made, _, folder = run(orchestrator=lambda m, t: late() if t == 2 else lead("MUTHOOTFIN")(m, t), fundamentals=lambda m, t: "Nothing.")
    assert isinstance(made, RunTimedOut) and (folder / "workspace/findings/macro.json").exists()


def test_a_late_stop_after_the_findings_still_reports(run):
    made, *_ = run(orchestrator=lambda m, t: late() if t == 2 else lead("MUTHOOTFIN")(m, t))
    assert made.verification_status == "partial" and any("stopped early" in line for line in made.not_covered)


# ---- the command line ----

@pytest.fixture
def command(monkeypatch, tmp_path, ingested):
    def go(stdin, *args, pipeline=None):
        out, err = io.TextIOWrapper(io.BytesIO(), encoding="utf8"), io.TextIOWrapper(io.BytesIO(), encoding="utf8")
        monkeypatch.setattr(sys, "stdin", io.TextIOWrapper(io.BytesIO(stdin.encode("utf8")), encoding="utf8"))
        monkeypatch.setattr(sys, "stdout", out)
        monkeypatch.setattr(sys, "stderr", err)
        monkeypatch.setattr(cli, "RUNS", tmp_path / "runs")
        monkeypatch.setattr(cli, "stock_data_server", lambda: nullcontext(None))
        monkeypatch.setattr(cli, "load_model", lambda: "model")
        if pipeline:
            monkeypatch.setattr(cli, "run_pipeline", pipeline)
        code = cli.main(list(args))
        out.seek(0), err.seek(0)
        return code, out.read(), err.read()
    return go


def test_stdout_is_only_json(command, run, ingested):
    made, *_ = run()

    def pipeline(company, model, server, runs, limits, progress, **options):
        print("a library that prints")
        progress("documents", "working")
        return made
    code, out, err = command(ingested("MUTHOOTFIN").company.model_dump_json(), pipeline=pipeline)
    assert code == 0 and json.loads(out)["symbol"] == "MUTHOOTFIN"
    assert 'PROGRESS {"step": "documents", "state": "working"}' in err and "a library that prints" in err


def test_bad_input_is_one_clear_line(command):
    code, out, err = command('{"symbol": "../x"}')
    assert code == 1 and out == "" and len(err.strip().splitlines()) == 1


def test_a_model_is_required(monkeypatch):
    for name in ("EQUITY_MODEL", "SENTIMENT_MODEL"):
        monkeypatch.delenv(name, raising=False)
    with pytest.raises(cli.SetupError, match="EQUITY_MODEL"):
        cli.load_model()


def test_converted_currency_is_explained_to_the_reader(run):
    made, *_ = run("INFY")
    assert any("converted from USD" in line and "own rupee accounts" in line for line in made.not_covered)
    assert not any("converted" in line for line in run("LICI")[0].not_covered)


def test_a_report_can_be_rebuilt_without_repeating_the_research(run, ingested, tmp_path):
    first, _, folder = run()
    model = ScriptedModel(scripts=finishers())  # no orchestrator or analyst: asking for one would fail
    made = run_pipeline(ingested("MUTHOOTFIN").company, model, None, tmp_path / "again", docs=ingested("MUTHOOTFIN").docs, findings=folder)
    assert [m.value for m in made.metrics] == [m.value for m in first.metrics] and set(model.seen) <= {"critic", "judge", "writer", "grader"}


def test_a_saved_report_is_scored_without_a_model(run, ingested, monkeypatch, capsys):
    made, _, folder = run("INFY")
    saved = json.loads((folder / "report.json").read_text(encoding="utf8"))
    del saved["score"]
    (folder / "report.json").write_text(json.dumps(saved), encoding="utf8")
    monkeypatch.setattr(cli, "load_model", lambda: pytest.fail("a model was loaded"))
    assert cli.main(["score", str(folder), "--docs", str(ingested("INFY").docs)]) == 0
    scored = json.loads(capsys.readouterr().out)
    assert scored["score"]["overall"] == made.score.overall and scored["symbol"] == "INFY"
    assert scored["stance"] == made.stance
    assert "score" not in json.loads((folder / "report.json").read_text(encoding="utf8"))  # the saved run is left as it was


def _seen_documents(command, ingested, run, tmp_path, monkeypatch, request):
    made, *_ = run()
    seen = {}

    def pipeline(company, model, server, runs, limits, progress, **options):
        seen.update(options)
        return made
    root = tmp_path / "docs"
    monkeypatch.setattr(cli, "documents_folder", lambda: root)
    body = json.loads(ingested("MUTHOOTFIN").company.model_dump_json()) | request(root)
    return command(json.dumps(body), pipeline=pipeline), seen, root


def test_a_run_reads_only_the_folder_it_is_given(command, ingested, run, tmp_path, monkeypatch):
    (code, out, err), seen, root = _seen_documents(command, ingested, run, tmp_path, monkeypatch, lambda r: {"docsDir": str(r / "MUTHOOTFIN")})
    assert code == 0 and seen["documents"] == root / "MUTHOOTFIN"


def test_without_a_folder_the_usual_one_is_read(command, ingested, run, tmp_path, monkeypatch):
    (code, out, err), seen, root = _seen_documents(command, ingested, run, tmp_path, monkeypatch, lambda r: {})
    assert code == 0 and seen["documents"] == root


@pytest.mark.parametrize("where", ["../elsewhere", "MUTHOOTFIN/../../elsewhere", "C:/Windows"])
def test_a_folder_outside_the_documents_folder_is_refused(command, ingested, run, tmp_path, monkeypatch, where):
    (code, out, err), seen, root = _seen_documents(command, ingested, run, tmp_path, monkeypatch, lambda r: {"docsDir": str(r / where) if not where.startswith("C:") else where})
    assert code == 1 and out == "" and "docsDir" in err and not seen


def test_the_industry_outlook_reaches_the_report(run):
    made, _, folder = run()
    assert (made.industry_outlook.outlook, made.industry_outlook.industry) == ("positive", "i")
    wire = json.loads((folder / "report.json").read_text(encoding="utf8"))
    assert wire["industryOutlook"]["cycleStage"] == "expansion" and "peerTrends" in wire["industryOutlook"]
    assert "## Industry outlook" in (folder / "report.md").read_text(encoding="utf8")


def test_without_an_industry_analyst_the_report_says_so(run):
    made, *_ = run(industry=lambda messages, turn: "Nothing to say.")
    assert made.industry_outlook is None and made.verification_status == "partial"
    assert any("industry" in line for line in made.not_covered)


def test_a_run_from_before_the_industry_analyst_can_be_scored_again(run, ingested, capsys):
    made, _, folder = run("INFY")
    plan = json.loads((folder / "workspace/plan.json").read_text(encoding="utf8"))
    del plan["questions"]["industry"]
    (folder / "workspace/plan.json").write_text(json.dumps(plan), encoding="utf8")
    saved = json.loads((folder / "report.json").read_text(encoding="utf8"))
    del saved["industryOutlook"]
    (folder / "report.json").write_text(json.dumps(saved), encoding="utf8")
    assert cli.main(["score", str(folder), "--docs", str(ingested("INFY").docs)]) == 0
    assert json.loads(capsys.readouterr().out)["industryOutlook"] is None
