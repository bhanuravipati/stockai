"""The answer code works out is not asked of the AI, and no later step changes it."""
from types import SimpleNamespace

from sentiment_agent.sources import SourceRegistry

from picks_agent import steps
from picks_agent.contract import CompanyInput, CompanyOutput, Question

YEARS = [{"year": "FY25", "cash": 90.0, "profit": 100.0}, {"year": "FY26", "cash": 95.0, "profit": 100.0}]
ASKS = [Question(id="cash_backed", domain="business", text="Cash?"), Question(id="policy", domain="impact", text="Policy?")]


def company(years):
    return CompanyInput.model_validate({"symbol": "ALPHA", "exchange": "NSE", "name": "Alpha Limited", "sector": "Industrials", "industry": "Tools", "evidence": [], "headlines": [], "cashYears": years})


def team(monkeypatch, years):
    asked = []

    def research(about, questions, *_):
        asked.extend(q.id for q in questions)
        return {"answers": [{"questionId": q.id, "score": 0, "reason": "By the AI.", "sourceIds": []} for q in questions], "redFlags": [], "gaps": []}

    monkeypatch.setattr(steps, "research", research)
    monkeypatch.setattr(steps, "page_kinds", lambda context: {})
    registry = SourceRegistry()
    context = SimpleNamespace(company=company(years), briefs=[], run=SimpleNamespace(questions=ASKS, today="2026-12-24", instructions=""), saved=lambda _: {"documents": []})
    it = object.__new__(steps.Research)
    it.model = it.lead_model = it.web = it.reader_model = None
    return asked, it.team(context, registry, []), registry


def test_code_answers_the_cash_question_and_the_ai_is_not_asked(monkeypatch):
    asked, got, registry = team(monkeypatch, YEARS)
    assert asked == ["policy"] and got["byCode"] == ["cash_backed"]
    assert [a["questionId"] for a in got["answers"]] == ["cash_backed", "policy"], "in the order asked"
    assert got["answers"][0]["score"] == 1 and "FY26" in registry.passage(got["answers"][0]["sourceIds"][0])


def test_without_yearly_figures_the_ai_is_asked_as_before(monkeypatch):
    asked, got, _ = team(monkeypatch, [])
    assert asked == ["cash_backed", "policy"] and got["byCode"] == []


def test_the_checker_neither_sees_nor_changes_it(monkeypatch):
    seen = []

    def reviewer(answers, flags, *_):
        seen.extend(a.question_id for a in answers)
        return [a.model_copy(update={"score": None, "reason": "", "source_ids": []}) for a in answers], flags, [], []

    monkeypatch.setattr(steps, "review_with_trims", reviewer)
    monkeypatch.setattr(steps, "agree", lambda final, objections, *_: ([{**a, "reason": "changed"} for a in final], []))
    monkeypatch.setattr(steps, "page_kinds", lambda context: {})
    _, saved, registry = team(monkeypatch, YEARS)
    whole = {"team": saved, "challenge": {"objections": []}}
    context = SimpleNamespace(saved=whole.__getitem__, company=company(YEARS), run=SimpleNamespace(today="2026-12-24"))
    it = object.__new__(steps.Research)
    it.lead_model = it.web = None
    got = it.check(context, registry, [])
    assert seen == ["policy"] and got["answers"][0] == saved["answers"][0] and got["answers"][1]["reason"] == "changed"


def test_the_output_says_which_answers_code_gave():
    assert CompanyOutput.model_fields["by_code"].get_default(call_default_factory=True) == []
