"""The log on the run page: real events only, each under its own company."""
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage
from langchain_core.tools import tool

from picks_agent.activity import LONGEST, about, listeners, summary
from picks_agent.budget import Budget


@tool
def web_search(query: str) -> str:
    """Search."""
    return "nothing"


@tool
def write_todos(text: str) -> str:
    """Housekeeping."""
    return "ok"


def test_nobody_watching_means_no_listener():
    assert listeners() == []
    assert len(Budget().callbacks()) == 2


def test_tools_and_answers_are_told_under_their_company():
    lines = []
    with about("AAA", "team", lines.append):
        callbacks = Budget().callbacks()
    web_search.invoke({"query": "AAA  orders\n" + "x" * 400}, {"callbacks": callbacks})
    write_todos.invoke({"text": "x"}, {"callbacks": callbacks})
    answer = AIMessage("hi", usage_metadata={"input_tokens": 1200, "output_tokens": 30, "total_tokens": 1230})
    GenericFakeChatModel(messages=iter([answer])).invoke("x", {"callbacks": callbacks})
    assert [(x["company"], x["step"], x["log"]["kind"]) for x in lines] == [("AAA", "team", "search"), ("AAA", "team", "ai")]
    assert lines[0]["log"]["text"].startswith("Searching the web: AAA orders x") and len(lines[0]["log"]["text"]) == LONGEST
    assert lines[1]["log"]["text"] == "AI answered: 1,200 tokens read, 30 written"


def test_a_step_sums_up_what_it_found_and_a_sample_says_nothing():
    assert summary("team", {"answers": [{"score": None}], "redFlags": []}) == []
    assert summary("team", {"answers": [{"score": 1}, {"score": None}], "redFlags": [{}], "usage": {}}) == ["1 of 2 questions answered, 1 red flag raised"]
    documents = [{"title": "Annual Report", "period": "2026", "status": "used", "reason": "", "pages": 259}, {"title": "Scan", "period": "", "status": "refused", "reason": "no text"}]
    assert summary("documents", {"documents": documents}) == ["Read Annual Report, 2026, 259 pages", "Could not use Scan: no text"]
