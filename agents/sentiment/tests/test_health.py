import json
import re
import threading

import pytest
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult

from sentiment_agent import tools as tools_module
from sentiment_agent.health import HealthInput, Point, main, problem_with, recent, run_health

SEGMENTS = ("news", "future", "macro", "industry")
INPUT = HealthInput(
    company_name="Acme Limited", symbol="ACME", exchange="NSE", today="2026-12-21",
    questions=[{"id": f"{s}_q", "segment": s, "text": "Good?"} for s in SEGMENTS],
    evidence=[{"id": "roe", "text": "Return on equity is 18.5%."}],
)


class Backend:
    def search(self, query):
        return [{"title": "A", "url": "https://a.example/x", "snippet": "Orders of 500 crore"}]

    def fetch(self, url):
        return "Orders of 500 crore"


def call(name, args):
    return AIMessage(content="", tool_calls=[{"name": name, "args": args, "id": name}])


def point(text="Orders reached 500 crore.", based_on=("news_q",), title="Orders"):
    return {"title": title, "text": text, "basedOn": list(based_on)}


class Model(BaseChatModel):
    """Plays the analysts, the reviewer and the writer, told apart by their system prompts."""

    broken: list = []
    reject: list = []
    trim: dict = {}
    events: list = []
    flags: list = []
    drafts: list = []
    searches: bool = True
    written: list = []

    @property
    def _llm_type(self):
        return "scripted"

    def bind_tools(self, tools, **kwargs):
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):
        return ChatResult(generations=[ChatGeneration(message=self._reply(messages))])

    def _reply(self, messages):
        system = messages[0].text
        if system.startswith("You check research claims"):
            ids = re.findall(r"- id (\S+) \(cites", messages[-1].text)
            return call("ReviewVerdicts", {"items": [
                {"id": i, "supported": i not in self.reject and i not in self.trim, "supportedPart": self.trim.get(i, "")} for i in ids
            ]})
        if system.startswith("You are the lead analyst"):
            self.written.append(messages[-1].text)
            return call("Narrative", self.drafts[min(len(self.written), len(self.drafts)) - 1] if self.drafts else {})
        segment = re.match(r"You are the (\w+) analyst", system).group(1)
        if segment in self.broken:
            raise ValueError("model down")
        if self.searches and not any(isinstance(m, ToolMessage) for m in messages):
            return call("web_search", {"query": segment})
        return call("SegmentReport", {
            "answers": [
                {"questionId": f"{segment}_q", "score": 1, "reason": "Orders of 500 crore.", "sourceIds": ["s1", "s99"]},
                {"questionId": "not_asked", "score": 2, "reason": "x", "sourceIds": ["s1"]},
            ],
            "events": self.events if segment == "news" else [],
            "redFlags": self.flags if segment == "news" else [],
        })


def run(model=None, **kwargs):
    return run_health(INPUT, model or Model(written=[]), Backend(), **kwargs)


def test_every_analyst_answers_only_its_questions_with_real_sources():
    out = run()
    assert {a.question_id for a in out.answers} == {f"{s}_q" for s in SEGMENTS}
    assert all(a.source_ids == ["s1"] for a in out.answers)
    assert [s.id for s in out.sources] == ["s1"]
    assert out.usage.searches == 4


def test_analysts_work_at_the_same_time():
    barrier = threading.Barrier(4, timeout=10)

    class Together(Backend):
        def search(self, query):
            barrier.wait()
            return super().search(query)

    assert not run_health(INPUT, Model(written=[]), Together()).gaps


def test_one_failed_analyst_leaves_a_gap_and_all_failing_stops_the_run():
    out = run(Model(broken=["macro"], written=[]))
    assert out.gaps == ["macro: model down"]
    assert "macro_q" not in {a.question_id for a in out.answers}
    with pytest.raises(RuntimeError, match="None of the analysts"):
        run(Model(broken=list(SEGMENTS), written=[]))


def test_answers_without_any_lookup_are_not_used():
    with pytest.raises(RuntimeError, match="did not look anything up"):
        run(Model(searches=False, written=[]))


def test_a_search_outage_is_a_failure_not_an_absence_of_news(monkeypatch):
    monkeypatch.setattr(tools_module, "RETRY_WAIT_SECONDS", 0)

    class Down(Backend):
        def search(self, query):
            raise OSError("down")

    with pytest.raises(RuntimeError, match="web search was not available"):
        run_health(INPUT, Model(written=[]), Down())


def event(date, what="Won an order.", ids=("s1",)):
    return {"date": date, "what": what, "impact": 2, "sourceIds": list(ids)}


def test_events_are_recent_sourced_and_dated_only_when_the_date_is_supported():
    events = [event("2020-01-01"), event("2027-02-01"), event("2026-12-01"), event("2026-11-01"), event("soon"), event("2026-12-02", ids=["s9"])]
    out = run(Model(events=events, trim={"a:news_event_2": "Won a small order."}, written=[]))
    assert [(e.date, e.text) for e in out.events] == [
        ("2026-12-01", "Won an order."), (None, "Won a small order."), (None, "Won an order."),
    ]


def test_what_the_reviewer_rejects_is_gone_from_the_report_and_the_write_up():
    model = Model(reject=["a:macro_q"], written=[])
    out = run(model)
    macro = next(a for a in out.answers if a.question_id == "macro_q")
    assert macro.score is None and out.removed_by_review == 1
    assert "macro_q" not in model.written[0] and "roe: Return on equity" in model.written[0]


def test_only_real_red_flags_are_kept():
    flag = {"type": "auditor", "detail": "Auditor resigned.", "sourceIds": ["s1"]}
    out = run(Model(flags=[{**flag, "problemExists": True}, {**flag, "detail": "All clean.", "problemExists": False}], written=[]))
    assert [f.detail for f in out.red_flags] == ["Auditor resigned."]


def test_the_writer_gets_one_chance_to_fix_invented_figures():
    bad = {"now": point("Orders reached 900 crore."), "drivers": [point(), point(based_on=["made_up"])]}
    model = Model(drafts=[bad, {"now": point(), "drivers": []}], written=[])
    out = run(model)
    assert "900" in model.written[1] and "names no evidence" in model.written[1]
    assert out.narrative.now.text == "Orders reached 500 crore."
    assert len(out.narrative.drivers) == 1  # the good one from the first draft is not lost
    assert run(Model(drafts=[bad], written=[])).narrative.now is None


def test_problem_with_reads_figures_and_ids():
    evidence = {"news_q": "Orders of Rs 1,500 crore, up 12.50%."}
    ok = Point(title="Orders", text="Orders are 1500 crore, up 12.5%, into 2027.", based_on=["news_q"])
    assert problem_with(ok, evidence, {2027.0}) is None
    assert "2027" in problem_with(ok, evidence, set())
    assert "news_q" in problem_with(ok.model_copy(update={"title": "See news_q"}), evidence, {2027.0})


def test_recent_window():
    assert recent("2026-12-21", "2026-12-21") == (True, "2026-12-21")
    assert recent("2026-01-01", "2026-12-21")[0] is False
    assert recent(None, "2026-12-21") == (True, None)


def test_main_says_when_no_model_is_set(monkeypatch, capsys):
    monkeypatch.setenv("SENTIMENT_MODEL", "")
    monkeypatch.setenv("PORTFOLIO_MODEL", "")
    assert main(json.dumps({})) == 1
    assert "No model is set" in capsys.readouterr().err
