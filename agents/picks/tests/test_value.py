"""The last step: what could make the valuation wrong. Code says the rest; this never sets a figure."""
import json

import pytest
import scripted
from conftest import company
from scripted import ScriptedModel, calls
from sentiment_agent.sources import SourceRegistry

from picks_agent.budget import Budget, CreditSpent
from picks_agent.company import CANNED_STEPS, Context, research_company, write_json
from picks_agent.contract import CompanyInput, CompanyOutput, Point, RunInput
from picks_agent.steps import Research
from picks_agent.value import _problem, explain_value

VALUATION = {
    "label": "overpriced", "fair": 1236.4, "price": 2180, "summary": "Overpriced: ₹2,180 now, 76% above the fair price of ₹1,236. Reaching it would be a 43% fall.",
    "views": [{"id": "view_industry", "text": "Its industry: ₹1,272, 71% overpriced. P/E 29.0 against 17.9."}], "assumes": "Today's price is fair if its free cash flow grows 65% next year.",
}
CHECKED = {"answers": [{"questionId": "guidance", "score": 1, "reason": "The order book is Rs 900 crore.", "sourceIds": []}], "objections": [], "redFlags": []}
DOUBT = {"title": "Orders could grow", "text": "The order book is Rs 900 crore.", "basedOn": ["guidance"]}


@pytest.fixture(autouse=True)
def role(monkeypatch):
    monkeypatch.setitem(scripted.OTHERS, "You say what could make a valuation wrong", "value")


def about(**change):
    return CompanyInput.model_validate({**company(), "valuation": VALUATION, **change})


def explain(*drafts, valued=None):
    m = ScriptedModel(scripts={"value": lambda messages, turn: calls(("NoteDraft", drafts[min(turn, len(drafts) - 1)]))})
    return m, explain_value(valued or about(), "2026-12-25", CHECKED, m, [])["valuationNote"]


def test_the_label_and_fair_price_come_from_code():
    m, note = explain({"couldBeWrong": DOUBT, "label": "underpriced", "fair": 9999})
    assert (note["label"], note["fair"], note["price"]) == ("overpriced", 1236.4, 2180)
    assert note["couldBeWrong"]["basedOn"] == ["guidance"] and "why" not in note
    assert len(m.seen["value"]) == 1


@pytest.mark.parametrize("bad,reason", [
    ("It costs 31.5 times earnings.", "31.5"), ("At this price you should sell.", "what to do"), ("The share price will fall to ₹1,272.", "predicts"),
])
def test_a_bad_point_is_asked_for_once_more_and_then_left_out(bad, reason):
    wrong = {"couldBeWrong": {**DOUBT, "text": bad}}
    m, note = explain(wrong, {"couldBeWrong": DOUBT})
    assert note["couldBeWrong"]["text"] == DOUBT["text"] and reason in m.seen["value"][1][-1].text
    m, note = explain(wrong)
    assert note is None and len(m.seen["value"]) == 2


def test_a_refused_answer_is_kept_with_the_reason():
    """Coforge came back blank on 25 December and nothing said why."""
    bad = {**DOUBT, "text": "It costs 31.5 times earnings."}
    m = ScriptedModel(scripts={"value": lambda messages, turn: calls(("NoteDraft", {"couldBeWrong": [bad, DOUBT][turn]}))})
    saved = explain_value(about(), "2026-12-25", CHECKED, m, [])
    assert saved["valuationNote"] and len(saved["rejected"]) == 1
    assert saved["rejected"][0]["text"] == bad["text"] and "31.5" in saved["rejected"][0]["problem"]


@pytest.mark.parametrize("text", [
    "Four of the five ways of looking agree.", "Three views say so.", "A small change in that figure changes the result a lot.", "The estimate is sensitive to its assumptions.",
])
def test_what_code_already_says_is_refused(text):
    assert "already" in _problem(Point(title="Doubt", text=text, based_on=["a"]), {"a": "x"}, set())


@pytest.mark.parametrize("valuation", [None, {**VALUATION, "label": "unknown", "fair": None}])
def test_nothing_to_explain_asks_no_model(valuation):
    m, note = explain({"couldBeWrong": DOUBT}, valued=about(valuation=valuation))
    assert note is None and "value" not in m.seen


@pytest.mark.parametrize("text", [
    "The share price should climb to its fair price.", "The stock could double from here.", "Shares may rise as the gap closes.",
    "Investors will gain when it reaches fair value.", "This is a good entry point.", "Avoid this share at today's price.",
])
def test_softer_forecasts_and_advice_are_refused_too(text):
    assert _problem(Point(title="Price", text=text, based_on=["a"]), {"a": "x"}, set())


@pytest.mark.parametrize("text", ["Its market share could rise.", "Profit may fall if orders slow.", "The price is above what its earnings support.", "It could avoid new debt."])
def test_plain_facts_about_the_business_are_kept(text):
    assert _problem(Point(title="Business", text=text, based_on=["a"]), {"a": "x"}, set()) is None


def finish(tmp_path, m, budget):
    """The company with every step but the last already saved."""
    run = RunInput.model_validate({"runId": "r1", "today": "2026-12-25", "previousRunId": None, "instructions": "", "questions": [], "companies": [about().model_dump(by_alias=True)]})
    context = Context(run, run.companies[0], [], tmp_path / "ABC")
    for name in ("documents", "team", "challenge", "check", "write"):
        write_json(context.folder / f"{name}.json", {**CANNED_STEPS[name](context), **(CHECKED if name == "check" else {})})
    write_json(context.folder / "sources.json", SourceRegistry().dump())
    steps = Research(m, m, None, budget, cache=tmp_path, user_docs=tmp_path, uploads=tmp_path).steps()
    state = research_company(context, steps, None, lambda line: None)
    return state, CompanyOutput.model_validate(json.loads((context.folder / "output.json").read_text(encoding="utf-8")))


def test_a_company_still_finishes_when_the_explanation_fails(tmp_path):
    state, output = finish(tmp_path, ScriptedModel(scripts={"value": lambda *_: 1 / 0}), Budget())
    assert state == "done" and output.valuation_note is None


def test_a_spent_budget_skips_the_explanation(tmp_path):
    spent = Budget(10, spent=10)
    with pytest.raises(CreditSpent):
        spent.check()
    m = ScriptedModel(scripts={"value": lambda *_: "never"})
    state, output = finish(tmp_path, m, spent)
    assert state == "done" and output.valuation_note is None and "value" not in m.seen


def test_the_explanation_reaches_the_report(tmp_path):
    m = ScriptedModel(scripts={"value": lambda *_: calls(("NoteDraft", {"couldBeWrong": DOUBT}))})
    state, output = finish(tmp_path, m, Budget())
    assert state == "done" and output.valuation_note.label == "overpriced"


def test_a_locked_file_costs_only_the_explanation(tmp_path, monkeypatch):
    def locked(path, data):
        raise PermissionError("locked")

    monkeypatch.setattr("picks_agent.steps.write_json", locked)
    m = ScriptedModel(scripts={"value": lambda *_: calls(("NoteDraft", {"couldBeWrong": DOUBT}))})
    state, output = finish(tmp_path, m, Budget())
    assert state == "done" and output.valuation_note is None


BOUGHT = "Q2 revenue rose 53.6% to Rs 6,170.8 crore, and organic constant-currency growth was 3.8%. Part of the growth comes from an acquisition."
GROWTH = {**CHECKED, "objections": [{"id": "objection_1", "text": BOUGHT, "sourceIds": []}]}


def grown(*texts, checked=GROWTH):
    """Coforge: both halves leaned on its growth, and neither said that almost all of it was bought."""
    drafts = [{"couldBeWrong": {"title": "The other side", "text": t, "basedOn": ["objection_1", "guidance"]}} for t in texts]
    m = ScriptedModel(scripts={"value": lambda messages, turn: calls(("NoteDraft", drafts[min(turn, len(drafts) - 1)]))})
    return m, explain_value(about(), "2026-12-25", checked, m, [])["valuationNote"]


def test_growth_is_not_told_without_the_part_that_was_not_bought():
    whole = "Revenue rose 53.6%, but only 3.8% without acquisitions."
    m, note = grown("Revenue rose 53.6% in the quarter.", whole)
    assert note["couldBeWrong"]["text"] == whole
    asked = m.seen["value"][1][-1].text
    assert "3.8%" in asked and "objection_1" in asked
    assert grown("Revenue rose 53.6% in the quarter.")[1] is None, "it is left out when the second try hides it too"


@pytest.mark.parametrize("text", ["The order book is Rs 900 crore.", "The price needs free cash flow growth that is hard to reach."])
def test_a_note_that_does_not_lean_on_its_growth_need_not_mention_it(text):
    m, note = grown(text)
    assert note and len(m.seen["value"]) == 1


@pytest.mark.parametrize("fact", ["Revenue rose 53.6%, helped by inorganic growth of 40%.", "Organic growth was not disclosed. Margin was 16%."])
def test_no_figure_without_acquisitions_means_nothing_to_ask_for(fact):
    m, note = grown("Revenue grew quickly.", checked={**CHECKED, "objections": [{"id": "objection_1", "text": fact, "sourceIds": []}]})
    assert note and len(m.seen["value"]) == 1


def test_a_story_may_not_give_the_industrys_figure_as_the_companys():
    evidence = {"a": "NSE active clients fell to 45.7 million (industry figure).", "b": "Objection: NSE active clients fell to 45.7 million."}
    from picks_agent.write import problem
    assert "whole industry" in problem(Point(title="Users", text="Users are falling, to 45.7 million.", based_on=["b"]), evidence, set())
    assert problem(Point(title="Users", text="Across the industry, clients fell to 45.7 million.", based_on=["b"]), evidence, set()) is None
