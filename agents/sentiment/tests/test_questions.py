from sentiment_agent.agent import load_catalog
from sentiment_agent.contract import NotApplicable, Proposal, ProposedQuestion, QuestionPlan
from sentiment_agent.questions import gate, researched, resolve

CATALOG = load_catalog()


def add(pillar, text, source="annual report", good="more is better"):
    return ProposedQuestion(pillar=pillar, text=text, public_source=source, plus_two_means=good)


def mark(question_id, reason="does not fit this company"):
    return NotApplicable(question_id=question_id, reason=reason)


def plan(add_=(), marks=(), packs=()):
    return gate(Proposal(add=list(add_), not_applicable=list(marks)), list(packs), CATALOG)


def ids(questions):
    return {q.id for q in questions}


def test_third_addition_to_a_pillar_is_rejected():
    result = plan([add("edge", "Is its brand trusted?"), add("edge", "Are patents strong?"), add("edge", "Do stores keep growing?")])
    assert [q.id for q in result.added] == ["added_edge_1", "added_edge_2"]
    assert len(result.rejected) == 1


def test_addition_to_reality_is_rejected():
    result = plan([add("reality", "Is the dividend rising?")])
    assert not result.added and len(result.rejected) == 1


def test_near_duplicate_is_rejected():
    result = plan([add("macro", "Does government policy support the company's industry?")])
    assert not result.added and len(result.rejected) == 1


def test_addition_without_a_public_source_is_rejected():
    assert not plan([add("edge", "Is morale high inside the company?", source=" ")]).added


def test_mark_without_reason_is_rejected():
    result = plan(marks=[mark("political_signals", "  ")])
    assert not result.not_applicable and len(result.rejected) == 1


def test_third_mark_in_a_pillar_is_rejected():
    result = plan(marks=[mark("policy_support"), mark("regulation"), mark("global_exposure")])
    assert len(result.not_applicable) == 2 and len(result.rejected) == 1


def test_marks_on_unknown_or_code_scored_questions_are_rejected():
    result = plan(marks=[mark("valuation"), mark("nonsense")])
    assert not result.not_applicable and len(result.rejected) == 2


def test_lender_plan_drops_debt_and_adds_bad_loans():
    chosen = ids(resolve(QuestionPlan(packs=["lender"]), CATALOG))
    assert "debt_level" not in chosen and "bad_loans" in chosen


def test_core_list_alone_has_35():
    assert len(resolve(QuestionPlan(), CATALOG)) == 35


def test_marked_question_is_left_out_and_added_one_is_in():
    result = plan([add("edge", "Is its brand trusted?")], [mark("political_signals")])
    chosen = ids(resolve(result, CATALOG))
    assert "political_signals" not in chosen and "added_edge_1" in chosen


def test_lender_questions_go_to_financials_specialist():
    plan_ = QuestionPlan(packs=["lender"])
    groups = researched(resolve(plan_, CATALOG), CATALOG)
    assert list(groups) == ["macro", "edge", "execution", "valuation", "financials"]
    assert ids(groups["financials"]) == {"margin_trend", "loan_deposit_growth", "bad_loans", "capital_adequacy"}
    assert "financials" not in researched(resolve(QuestionPlan(), CATALOG), CATALOG)


def test_only_the_judgment_questions_go_to_the_valuation_specialist():
    groups = researched(resolve(QuestionPlan(), CATALOG), CATALOG)
    assert list(groups) == ["macro", "edge", "execution", "valuation"]
    assert [q.id for q in groups["valuation"]] == ["premium_justified", "margin_of_safety"]


def test_figures_questions_never_go_to_a_specialist():
    groups = researched(resolve(QuestionPlan(packs=["lender"]), CATALOG), CATALOG)
    sent = {q.id for mine in groups.values() for q in mine}
    assert not sent & set(CATALOG["byCode"])
    assert "pb_value" in CATALOG["byCode"] and "pb_value" not in sent

