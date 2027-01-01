"""The check step: a refused answer keeps the part that is proven, and every claim gets its latest status."""
import json
from types import SimpleNamespace

import pytest
from sentiment_agent.sources import SourceRegistry

from picks_agent import steps

POLICY = "The central bank raised the cap for small loans to 85%; new rules add compliance costs. Net effect is mixed."
NOTICE = "Alpha Finance faces a show-cause notice alleging evasion, with a penalty of Rs 9,292 crore."
PAGES = {
    "s1": "The central bank raised the cap for small loans to 85% from 2026.",
    "s2": NOTICE,
    "s3": "Alpha Finance gets relief. The High Court has stayed proceedings over a Rs 9,292 crore tax penalty.",
}


def run(monkeypatch, answers, supported, objections=(), flags=(), compare=lambda answers, objections, *_: (answers, []), cuts=()):
    """`supported(text)` plays the reviewer, `compare` the reading of the whole report at the end."""
    monkeypatch.setattr(steps, "agree", compare)
    registry = SourceRegistry()
    for n, text in enumerate(PAGES.values(), 1):
        registry.add_passage(registry.add(f"https://a.example/{n}", f"Page {n}"), text)
    calls = []

    def reviewer(answers, flags, *_):
        calls.append([a.question_id for a in answers])
        removed = [{"id": f"a:{a.question_id}", "claim": a.reason, "sourceIds": a.source_ids, "why": "x"} for a in answers if a.score is not None and not supported(a.reason)]
        gone = {r["id"][2:] for r in removed}
        return [a.model_copy(update={"score": None, "reason": "", "source_ids": []}) if a.question_id in gone else a for a in answers], flags, removed, list(cuts) if len(calls) == 1 else []

    monkeypatch.setattr(steps, "review_with_trims", reviewer)
    monkeypatch.setattr(steps, "page_kinds", lambda context: {})
    saved = {"team": {"answers": answers, "redFlags": list(flags)}, "challenge": {"objections": list(objections)}}
    context = SimpleNamespace(saved=saved.__getitem__, company=SimpleNamespace(name="Alpha Finance Limited", industry="Credit Services"), run=SimpleNamespace(today="2026-12-23"))
    research = object.__new__(steps.Research)  # only the two things the step uses, no models
    research.lead_model = research.web = None
    return calls, research.check(context, registry, [])


def answer(qid, score, reason, *ids):
    return {"questionId": qid, "score": score, "reason": reason, "sourceIds": list(ids)}


def test_a_refused_answer_keeps_its_proven_part_with_a_softer_mark(monkeypatch):
    calls, got = run(monkeypatch, [answer("policy", 2, POLICY, "s1")], lambda t: t.startswith("The central bank") and "mixed" not in t)
    assert got["answers"][0] == answer("policy", 1, "The central bank raised the cap for small loans to 85%.", "s1")
    assert len(calls) == 2 and got["removedByReview"] == 0
    assert "compliance costs" in json.dumps(got["trimmed"])


@pytest.mark.parametrize("qid,reason,supported", [
    ("policy", POLICY, lambda t: t.startswith("Net")),  # the main fact itself is not proven
    ("policy", "Net effect is mixed.", lambda t: False),  # nothing to split
    ("crowd_mood", POLICY, lambda t: t.startswith("The central bank") and "mixed" not in t),  # has its own rules
])
def test_an_answer_without_a_proven_main_fact_still_goes(monkeypatch, qid, reason, supported):
    _, got = run(monkeypatch, [answer(qid, 1, reason, "s1")], supported)
    assert got["answers"][0]["score"] is None and got["removedByReview"] == 1


def test_a_removed_objection_is_not_rescued(monkeypatch):
    objection = {"id": "objection_1", "severity": 2, "questionId": None, "text": POLICY, "sourceIds": ["s1"]}
    calls, got = run(monkeypatch, [], lambda t: "mixed" not in t, objections=[objection])
    assert got["objections"] == [] and len(calls) == 1


def test_answers_objections_and_flags_get_the_stage_and_latest_status(monkeypatch):
    objection = {"id": "objection_1", "severity": 3, "questionId": "clean_record", "text": NOTICE, "sourceIds": ["s2"]}
    flag = {"type": "fraud_action", "detail": NOTICE, "sourceIds": ["s2"]}
    auditor = {"type": "auditor", "detail": "The auditor resigned, alleging missing papers.", "sourceIds": ["s2"]}
    _, got = run(monkeypatch, [answer("clean_record", -1, NOTICE, "s2")], lambda t: True, [objection], [flag, auditor])
    for text, ids in [(got["answers"][0]["reason"], got["answers"][0]["sourceIds"]), (got["objections"][0]["text"], got["objections"][0]["sourceIds"]), (got["redFlags"][0]["detail"], got["redFlags"][0]["sourceIds"])]:
        assert "paused" in text and ids == ["s2", "s3"]
    assert [f["stage"] for f in got["redFlags"]] == ["alleged", "found"]
    assert got["answers"][0]["score"] == -1, "a pause is not a ruling, so the mark stays"


def test_a_claim_a_tribunal_cancelled_no_longer_weighs_like_an_open_one(monkeypatch):
    monkeypatch.setitem(PAGES, "s3", "Alpha Finance: the tribunal quashed the Rs 9,292 crore penalty notice.")
    objection = {"id": "objection_1", "severity": 3, "questionId": "clean_record", "text": NOTICE, "sourceIds": ["s2"]}
    _, got = run(monkeypatch, [], lambda t: True, [objection], [{"type": "fraud_action", "detail": NOTICE, "sourceIds": ["s2"]}])
    assert got["redFlags"] == [] and got["objections"][0]["severity"] == 2 and "cancelled" in got["objections"][0]["text"]


def test_a_page_about_another_company_gives_no_status(monkeypatch):
    monkeypatch.setitem(PAGES, "s3", "Beta Bank: the High Court has stayed proceedings over a Rs 9,292 crore tax penalty.")
    _, got = run(monkeypatch, [answer("clean_record", -1, NOTICE, "s2")], lambda t: True)
    assert got["answers"][0]["reason"] == NOTICE


HIGHLIGHTS = "Alpha Finance Ltd Q2 highlights\nNegative Points\nProvision coverage ratio on stage 3 assets declined to 33.3% from 43.2%.\n"


def test_bad_news_on_a_cited_page_ends_up_in_the_report(monkeypatch):
    monkeypatch.setitem(PAGES, "s1", HIGHLIGHTS)
    _, got = run(monkeypatch, [answer("latest_results", 2, "Profit rose 77%.", "s1")], lambda t: True)
    assert got["answers"][0]["score"] == 1 and "33.3% from 43.2%" in got["answers"][0]["reason"]


CASH = "Net cash generated from operating activities 1,241.18\nLoans disbursed (net) (15,217.17)\nNet cash used in operating activities (13,975.99)"


def test_the_last_check_is_fair_to_a_lender(monkeypatch):
    monkeypatch.setitem(PAGES, "s1", CASH)
    reason = "Net cash used in operating activities was Rs (13,975.99) crore, so profit is not cash."
    objection = {"id": "objection_1", "severity": 2, "questionId": None, "text": reason, "sourceIds": ["s1"]}
    _, got = run(monkeypatch, [answer("cash_backed", -2, reason, "s1")], lambda t: True, [objection])
    assert got["answers"][0]["score"] == 0 and got["objections"][0]["severity"] == 1


def test_a_later_figure_on_a_page_nobody_cited_ends_up_in_the_report(monkeypatch):
    monkeypatch.setitem(PAGES, "s2", "In Q2 FY27 the AUM of Alpha Finance grew 62% to Rs 43,878 crore.")
    _, got = run(monkeypatch, [answer("order_book", 1, "AUM reached Rs 401 billion at 30 June 2026.", "s1")], lambda t: True)
    assert "43,878" in got["answers"][0]["reason"] and got["answers"][0]["sourceIds"] == ["s1", "s2"]


AUDIT = "Audit opinions are clean, with no pledge on promoter shares. A subsidiary dealt with a related party for INR 2,430.67 Cr against a limit of INR 4,000 Cr. The company says these are at arm's length."


def test_a_wrong_phrase_in_the_first_sentence_does_not_take_the_proven_rest_with_it(monkeypatch):
    """Eicher's governance answer was lost to one phrase on pledges, though the checker wrote that the rest was supported."""
    _, got = run(monkeypatch, [answer("governance", 1, AUDIT, "s1")], lambda t: "pledge" not in t)
    kept = got["answers"][0]
    assert kept["score"] == 0 and "2,430.67" in kept["reason"] and "pledge" not in kept["reason"], "the main fact is gone, so it speaks neither for nor against"
    assert "pledge" in got["trimmed"][0]["claim"]


def test_a_proven_rest_that_no_longer_answers_the_question_goes(monkeypatch):
    reason = "No penalty was found. Sales were Rs 12,824 crore. Profit was Rs 2,589 crore."
    _, got = run(monkeypatch, [answer("clean_record", 2, reason, "s1")], lambda t: "penalty" not in t)
    assert got["answers"][0]["score"] is None


def test_the_whole_report_is_compared_last_and_a_failure_there_is_told(monkeypatch):
    seen = []

    def compare(answers, objections, *_):
        seen.append((len(answers), len(objections)))
        return [{**answers[0], "reason": "compared"}], ["not compared"]

    _, got = run(monkeypatch, [answer("policy", 0, POLICY, "s1")], lambda t: True, compare=compare)
    assert seen == [(1, 0)] and got["answers"][0]["reason"] == "compared" and got["gaps"] == ["not compared"]


def test_what_the_checker_cut_from_an_answer_is_kept_on_record(monkeypatch):
    cut = {"id": "a:policy", "claim": POLICY, "keptAs": "The cap is 85%.", "why": "costs not shown"}
    _, got = run(monkeypatch, [answer("policy", 1, POLICY, "s1")], lambda t: True, cuts=[cut])
    assert got["shortened"] == [cut]


def test_what_was_not_found_is_kept_beside_the_facts_and_never_sent_to_the_checker(monkeypatch):
    """IIFL: "but no dated five-year plan was found" cost the whole answer, though its facts were on the page."""
    seen = []
    reason = "The central bank raised the cap to 85%, but no figure for the company was given."
    _, got = run(monkeypatch, [answer("policy", 1, reason, "s1")], lambda t: not seen.append(t))
    assert seen == ["The central bank raised the cap to 85%."]
    assert got["answers"][0]["reason"] == "The central bank raised the cap to 85%. No figure for the company was given."
    _, got = run(monkeypatch, [answer("policy", 1, reason, "s1")], lambda t: False)
    assert got["answers"][0]["score"] is None and got["answers"][0]["reason"] == ""


def test_a_true_answer_with_the_wrong_page_beside_it_returns_with_the_right_one(monkeypatch):
    verdicts = iter([False, True])  # refused against s1, proven against s2
    calls, got = run(monkeypatch, [answer("clean_record", -2, NOTICE, "s1")], lambda t: next(verdicts))
    back = got["answers"][0]
    assert back["score"] == -1 and "s2" in back["sourceIds"] and "s1" not in back["sourceIds"] and NOTICE.rstrip(".") in back["reason"]
    assert calls == [["clean_record"], ["clean_record_further0"]]
    assert got["removedByReview"] == 0 and got["returned"][0]["sourceIds"] == ["s2"]
