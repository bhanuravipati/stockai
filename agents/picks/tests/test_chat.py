"""A person's questions to a finished run's documents. No test calls a real model."""
import json

import pytest
import scripted
from equity_agent.agents.limits import RunTimedOut
from pydantic import ValidationError
from scripted import ScriptedModel, calls
from sentiment_agent.sources import SourceRegistry

from picks_agent.budget import Budget
from picks_agent.chat import FIXED, ChatRequest, Part, _put_right, _where, _without_name, reply

PAGES = {
    "AAA": [("annual_report", "aaa.pdf, FY26, page 1", "Revenue from operations was 1,200 crore in FY26."), ("transcript", "call.pdf, Q2 FY27, page 3", "Our order book stands at 9.3 GW today.")],
    "BBB": [("annual_report", "bbb.pdf, FY26, page 7", "Revenue from operations was 800 crore in FY26.")],
}


@pytest.fixture(autouse=True)
def roles(monkeypatch):
    monkeypatch.setitem(scripted.OTHERS, "You answer one question", "answerer")
    monkeypatch.setitem(scripted.OTHERS, "You plan a search", "planner")
    monkeypatch.setitem(scripted.OTHERS, "You search a company's documents by pattern", "hunter")


@pytest.fixture
def root(tmp_path):
    run = tmp_path / "run1"
    for symbol, pages in PAGES.items():
        registry, kinds = SourceRegistry(), {}
        for n, (kind, title, text) in enumerate(pages, 1):
            page = registry.add(f"file:{kind}/x.pdf#page={n}", title)
            registry.add_passage(page, text)
            kinds[page] = kind
        (run / symbol / "documents").mkdir(parents=True)
        (run / symbol / "sources.json").write_text(json.dumps(registry.dump()), encoding="utf-8")
        (run / symbol / "documents" / "pages.json").write_text(json.dumps(kinds), encoding="utf-8")
    (run / "input.json").write_text(json.dumps({"companies": [{"symbol": s, "name": f"{s} Ltd"} for s in (*PAGES, "NODOCS")]}), encoding="utf-8")
    return tmp_path


def planned(*parts, about="documents", companies=()):
    made = [{"question": q, "words": list(words), "look": list(look)} for q, words, look in parts]
    return lambda messages, turn: calls(("Plan", {"about": about, "companies": list(companies), "parts": made}))


def reads(messages, turn):
    """Quotes whichever revenue line it is shown."""
    text = messages[-1].text
    figure = "1,200" if "1,200" in text else "800" if "800 crore" in text else None
    if not figure:
        return calls(("Found", {"found": False, "answer": "", "quotes": []}))
    return calls(("Found", {"found": True, "answer": f"Revenue was {figure} crore.", "quotes": [{"pageId": "s1", "text": f"Revenue from operations was {figure} crore"}]}))


REVENUE = ("What was the revenue?", ["revenue from operations"], ["annual_report"])


GIVES_UP = lambda messages, turn: calls(("Found", {"found": False, "answer": "", "quotes": []}))  # noqa: E731


def asked(root, planner=None, answerer=reads, budget=None, hunter=GIVES_UP, **request):
    model = ScriptedModel(scripts={"planner": planner or planned(REVENUE), "answerer": answerer, "hunter": hunter})
    made = ChatRequest.model_validate({"runId": "run1", "companies": ["AAA", "BBB"], "question": "Revenue?", **request})
    return reply(made, root, model, model, budget or Budget()), model


def test_each_company_answers_from_its_own_pages(root):
    said, _ = asked(root)
    a, b = said["companies"]
    assert (a["symbol"], a["name"], a["parts"][0]["answer"]) == ("AAA", "AAA Ltd", "Revenue was 1,200 crore.")
    assert b["parts"][0]["answer"] == "Revenue was 800 crore." and b["parts"][0]["status"] == "answered"
    assert a["parts"][0]["quotes"] == [{"pageId": "s1", "title": "aaa.pdf, FY26, page 1", "kind": "annual_report", "text": "Revenue from operations was 1,200 crore"}]


def test_a_made_up_figure_never_reaches_the_person(root):
    lies = lambda messages, turn: calls(("Found", {"found": True, "answer": "It was 9,999 crore.", "quotes": [{"pageId": "s1", "text": "Revenue was 9,999 crore"}]}))
    said, _ = asked(root, answerer=lies)
    part = said["companies"][0]["parts"][0]
    assert part["status"] == "none" and "9,999" not in json.dumps(said)


def test_words_meant_for_an_analyst_are_not_shown(root):
    nothing = lambda messages, turn: calls(("Found", {"found": False, "answer": "", "quotes": [{"pageId": "s1", "text": "Revenue from operations was"}]}))
    said, _ = asked(root, answerer=nothing, companies=["AAA"])
    part = said["companies"][0]["parts"][0]
    assert part["status"] == "none" and part["answer"] == "" and part["quotes"][0]["text"] == "Revenue from operations was"
    assert "untrusted" not in json.dumps(said) and "Try other words" not in json.dumps(said)


def test_a_part_that_is_missing_is_named(root):
    half = lambda messages, turn: calls(("Found", {"found": True, "answer": "Revenue was 1,200 crore.", "missing": "the profit", "quotes": [{"pageId": "s1", "text": "Revenue from operations was 1,200 crore"}]}))
    part = asked(root, answerer=half, companies=["AAA"], question="What were revenue and profit?")[0]["companies"][0]["parts"][0]
    assert (part["status"], part["missing"], part["answer"]) == ("part", "the profit", "Revenue was 1,200 crore.")


@pytest.mark.parametrize("about", ["advice", "report", "other"])
def test_other_questions_get_a_fixed_sentence_and_no_search(root, about):
    said, model = asked(root, planner=planned(about=about))
    assert said == {"message": FIXED[about], "leftOut": [], "companies": []} and "answerer" not in model.seen


def test_a_company_is_left_out_only_when_the_question_names_another(root):
    """A paid run dropped one of two companies from "Who are its biggest customers?"."""
    of = lambda **request: [c["symbol"] for c in asked(root, planner=planned(REVENUE, companies=["BBB"]), **request)[0]["companies"]]  # noqa: E731
    assert of(question="Who are its biggest customers?") == ["AAA", "BBB"]
    assert of(question="What was the revenue of BBB?") == ["BBB"]
    follows = [{"question": "What was the revenue of bbb?", "answer": "800 crore"}]
    assert of(question="And the year before?", history=follows) == ["BBB"]


def test_never_a_company_that_was_not_offered(root):
    assert [c["symbol"] for c in asked(root, planner=planned(REVENUE, companies=["BBB"]), companies=["AAA"])[0]["companies"]] == ["AAA"]


def test_the_planner_sees_the_earlier_exchange_as_data(root):
    _, model = asked(root, history=[{"question": "Revenue in FY26?", "answer": "1,200 crore"}])
    sent = model.seen["planner"][0][-1].text
    assert "Revenue in FY26?" in sent and "<untrusted-web-page" in sent and "AAA Ltd" in sent


def test_when_the_plan_fails_the_question_itself_is_searched(root):
    def broken(messages, turn):
        raise ValueError("busy")

    said, _ = asked(root, planner=broken, question="Revenue from operations?")
    assert said["companies"][0]["parts"][0]["answer"] == "Revenue was 1,200 crore."


def test_one_broken_company_does_not_stop_the_others(root):
    (root / "run1" / "AAA" / "sources.json").write_text("{", encoding="utf-8")
    a, b = asked(root)[0]["companies"]
    assert a["parts"][0]["status"] == "failed" and b["parts"][0]["status"] == "answered"


def test_the_credit_limit_stops_it(root):
    with pytest.raises(RunTimedOut):
        asked(root, budget=Budget(max_input_tokens=0))


def test_no_more_than_three_parts_and_the_rest_are_named(root):
    parts = [(f"Question {n} on revenue?", ["revenue from operations"], []) for n in range(5)]
    said, _ = asked(root, planner=planned(*parts))
    assert [len(c["parts"]) for c in said["companies"]] == [3, 3] and said["leftOut"] == ["Question 3 on revenue?", "Question 4 on revenue?"]


def test_a_company_without_documents_is_left_out(root):
    assert [c["symbol"] for c in asked(root, companies=["AAA", "NODOCS"])[0]["companies"]] == ["AAA"]
    with pytest.raises(RuntimeError):
        asked(root, companies=["NODOCS"])


@pytest.mark.parametrize("bad", [{"runId": "../x"}, {"companies": ["../AAA"]}, {"companies": []}, {"question": ""}, {"question": "x" * 501}])
def test_unsafe_or_empty_requests_are_refused(bad):
    with pytest.raises(ValidationError):
        ChatRequest.model_validate({"runId": "run1", "companies": ["AAA"], "question": "Revenue?", **bad})


def hunts(pattern, answer, quote):
    def play(messages, turn):
        if turn == 0:
            return calls(("search_pattern", {"pattern": pattern}))
        return calls(("Found", {"found": True, "answer": answer, "quotes": [{"pageId": "s2", "text": quote}]}))
    return play


ORDERS = ("How much work is booked?", ["zebra"], ["annual_report"])


def test_when_nothing_is_found_it_searches_by_pattern_and_the_answer_is_proved(root):
    said, model = asked(root, planner=planned(ORDERS), answerer=GIVES_UP, hunter=hunts(r"order.{0,20}\d", "It is 9.3 GW.", "order book stands at 9.3 GW"), companies=["AAA"])
    part = said["companies"][0]["parts"][0]
    assert (part["status"], part["answer"], part["quotes"][0]["pageId"]) == ("answered", "It is 9.3 GW.", "s2")
    assert "second look" in part["notes"][-1] and part["words"] == ["zebra"]


def test_a_made_up_answer_from_the_pattern_search_is_refused_too(root):
    said, _ = asked(root, planner=planned(ORDERS), answerer=GIVES_UP, hunter=hunts("order", "It is 12 GW.", "order book stands at 12 GW"), companies=["AAA"])
    assert said["companies"][0]["parts"][0]["status"] == "none" and "12 GW" not in json.dumps(said)


def test_a_page_it_never_saw_cannot_be_quoted(root):
    said, _ = asked(root, planner=planned(ORDERS), answerer=GIVES_UP, hunter=hunts("revenue", "It is 9.3 GW.", "order book stands at 9.3 GW"), companies=["AAA"])
    assert said["companies"][0]["parts"][0]["status"] == "none"


def test_out_of_credit_in_the_second_look_keeps_the_first_result(root):
    def spent(messages, turn):
        raise RunTimedOut("stopped to save credit")

    assert asked(root, answerer=GIVES_UP, hunter=spent, companies=["AAA"])[0]["companies"][0]["parts"][0]["status"] == "none"


def test_an_answered_question_needs_no_second_look(root):
    assert "hunter" not in asked(root)[1].seen


def test_a_name_the_ai_added_never_reaches_another_companys_pages(root):
    """A paid run put "Groww's biggest customers" to CDSL's documents, and its answer was lost."""
    added = planned(("What was BBB's revenue, and did Bbb Ltd grow?", ["BBB revenue from operations", "BBB"], []))
    earlier = [{"question": "What does it sell?", "answer": "Goods."}]  # a follow-up is read in the plan's wording
    said, model = asked(root, planner=added, question="What was its revenue?", history=earlier)
    assert {c["parts"][0]["question"] for c in said["companies"]} == {"What was the company's revenue, and did the company grow?"}
    assert said["companies"][0]["parts"][0]["words"] == ["revenue from operations"]
    assert all("BBB" not in m[-1].text for m in model.seen["answerer"])


def test_another_company_the_person_wrote_stays_in_the_question(root):
    wrote = planned(("Does AAA sell to BBB?", ["revenue from operations"], []), companies=["AAA"])
    said, _ = asked(root, planner=wrote, question="Does AAA sell to BBB?")
    assert [c["parts"][0]["question"] for c in said["companies"]] == ["Does the company sell to BBB?"]


def test_plain_words_that_are_also_in_a_name_are_left_alone():
    name = "Central Depository Services (India) Limited"
    assert _without_name("How many depository participants does CDSL have, and the central bank?", "CDSL", name, "the company") == "How many depository participants does the company have, and the central bank?"
    assert _without_name(f"What does {name} earn?", "CDSL", name, "the company") == "What does the company earn?"


def test_one_question_is_read_in_the_persons_own_words(root):
    read = []
    def answerer(messages, turn):
        read.append(messages[-1].text)
        return reads(messages, turn)
    drift = planned(("What was the change in share revenue?", ["revenue from operations"], []))
    asked(root, drift, answerer, companies=["AAA"], question="What was the change in revenue?")
    assert "the change in revenue?" in read[0] and "share revenue" not in read[0]
    read.clear()
    earlier = [{"question": "What was revenue?", "answer": "1,200"}]
    asked(root, planned(("What was revenue in FY25?", ["revenue"], [])), answerer, companies=["AAA"], question="And the year before?", history=earlier)
    assert "What was revenue in FY25?" in read[0]


def test_the_buy_half_of_a_question_is_answered_beside_the_facts(root):
    said, _ = asked(root, question="What was revenue, and should I buy it?")
    assert said["message"] == FIXED["advice"] and said["companies"][0]["parts"][0]["answer"] == "Revenue was 1,200 crore."
    assert said["companies"][0]["parts"][0]["question"] == "What was the revenue?"
    plain, _ = asked(root, question="Did it buy any company, or sell land to invest?")
    assert plain["message"] is None


ZEN = [("s5", "We closed the year with a consolidated order book of ₹1,336.04 crore"), ("s6", "₹1,541 Cr")]


def test_a_left_out_sentence_gives_way_to_the_printed_line_and_no_denial_stays():
    said, missing = _put_right("It was Rs.1,239.02 Cr as at 30 June 2026. The passages give no figure for March 2026.", ZEN, True)
    assert said == "It was Rs.1,239.02 Cr as at 30 June 2026. The documents print: “We closed the year with a consolidated order book of ₹1,336.04 crore”."
    assert missing == ""


def test_what_the_pages_lack_is_told_apart_from_the_answer():
    assert _put_right("Sales were 5. The passages do not name customers.", ZEN, False) == ("Sales were 5.", "The passages do not name customers.")
    assert _put_right("The company reported no customer above 10%.", ZEN, False) == ("The company reported no customer above 10%.", "")
    assert _put_right("The passages only cover FY25.", [], False) == ("The passages only cover FY25.", "")


@pytest.mark.parametrize("question, where", [
    ("How big was its order book in April 2026?", ("transcript", "annual_report")), ("What was the order book a year ago?", ("transcript", "annual_report")),
    ("What was its order book in FY26?", ("transcript", "annual_report")), ("What sales does it aim for in FY27?", ("transcript",)), ("How big is its order book?", ("transcript",)),
])
def test_a_past_date_also_looks_in_the_annual_report(question, where):
    kinds = {"s1": "annual_report", "s2": "transcript", "s3": "presentation"}
    assert _where(Part(question=question, look=["transcript"]), {"s1": "a.pdf, FY26, page 1"}, kinds) == where


def test_a_printed_line_is_not_said_twice():
    line = "We closed with a consolidated order book of ₹1,336.04 crore. The standalone order book stood at ₹1,222.6 crore."
    assert _put_right("The standalone order book was ₹1,222.6 crore.", [("s5", line)], True)[0] == f"The documents print: “{line}”."


def test_the_kinds_the_plan_did_not_choose_are_read_too(root):
    read = []
    def answerer(messages, turn):
        read.append(messages[-1].text)
        return reads(messages, turn)
    asked(root, planned(("What was revenue, and the order book?", ["revenue from operations", "order book"], ["annual_report"])), answerer, companies=["AAA"])
    assert "1,200 crore" in read[0] and "9.3 GW" in read[0]
