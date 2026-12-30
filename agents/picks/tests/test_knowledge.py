"""The knowledge base: finding passages is free; one small call answers from them and must quote the page."""
import pytest
import scripted
from equity_agent.agents.limits import RunTimedOut
from langchain.agents import create_agent
from langchain_core.callbacks import BaseCallbackHandler
from scripted import ScriptedModel, calls, results
from sentiment_agent.sources import SourceRegistry

from picks_agent import knowledge
from picks_agent.knowledge import Asked, Found, Knowledge, Passage, ask, check, knowledge_tools

FILLER = "The company held its annual general meeting and thanked every employee for the year. " * 30
PAGES = [
    ("annual_report", "Annual Report, FY26, page 1", "(₹ in million)\n" + FILLER + "\nNet cash generated from operating activities 4,210.5 3,980.2\n" + FILLER),
    ("annual_report", "Annual Report, FY26, page 2", FILLER),
    ("transcript", "Call, Q2 FY27, page 3", "Our order book stands at 9.3 GW as of September 2026, to be delivered over two years."),
]


@pytest.fixture(autouse=True)
def roles(monkeypatch):
    monkeypatch.setitem(scripted.OTHERS, "You answer one question", "answerer")


def library():
    registry, kinds = SourceRegistry(), {}
    for n, (kind, title, text) in enumerate(PAGES, 1):
        page = registry.add(f"https://a.example/{kind}.pdf#page={n}", title)
        registry.add_passage(page, text)
        kinds[page] = kind
    return registry, kinds


def model(answer="It is 9.3 GW.", *quotes, found=True):
    reply = calls(("Found", {"found": found, "answer": answer, "quotes": [{"pageId": p, "text": t} for p, t in quotes]}))
    return ScriptedModel(scripts={"answerer": lambda messages, turn: reply})


def asked(m, question="How large is the order book?", words=("order book",), kinds=("transcript",)):
    registry, page_kinds = library()
    return ask(m, registry, question, Knowledge(registry, page_kinds).find(list(words), kinds))


def test_a_passage_is_the_right_part_of_a_long_page_and_keeps_the_unit():
    registry, kinds = library()
    first = Knowledge(registry, kinds).find(["cash generated from operating activities"], ("annual_report",))[0]
    assert first.page_id == "s1" and "4,210.5" in first.text and len(first.text) < 2000
    assert "INR Mn" in first.title, "a figure without its unit is worse than none"


def test_only_the_kinds_asked_for_and_nothing_for_unknown_words():
    registry, kinds = library()
    base = Knowledge(registry, kinds)
    assert base.find(["order book"], ("annual_report",)) == [] and base.find(["zebra"], ("transcript",)) == []


def test_another_way_of_saying_it_is_enough():
    registry, kinds = library()
    assert Knowledge(registry, kinds).find(["unfilled contracts", "order book"], ("transcript",))[0].page_id == "s3"


def test_an_answer_comes_with_its_quote_and_page():
    text = asked(model("It is 9.3 GW.", ("s3", "Our order  book stands at 9.3 GW")))
    assert "It is 9.3 GW." in text and "[s3]" in text and "order  book stands at 9.3 GW" in text


def test_a_quote_that_is_not_on_the_page_is_not_passed_on():
    text = asked(model("It is 12 GW.", ("s3", "Our order book stands at 12 GW")))
    assert "12 GW" not in text and "could not be proved" in text and "s3" in text


def test_a_figure_the_quotes_do_not_have_drops_the_answer_but_keeps_the_quote():
    text = asked(model("It is 9.3 GW, up 40%.", ("s3", "order book stands at 9.3 GW")))
    assert "40" not in text and "order book stands at 9.3 GW" in text


def test_a_quote_naming_a_page_that_was_not_shown_is_refused():
    assert "could not be proved" in asked(model("Yes.", ("s1", "Net cash generated from operating activities")))


def test_nothing_found_costs_no_call_when_no_passage_matches():
    m = model()
    assert "Nothing" in asked(m, words=("zebra",)) and m.seen == {}
    assert "not in the passages" in asked(model("", found=False))


def test_page_text_is_marked_as_data():
    m = model("It is 9.3 GW.", ("s3", "order book stands at 9.3 GW"))
    asked(m)
    assert '<untrusted-web-page source="s3">' in m.seen["answerer"][0][-1].text


def test_a_failed_call_is_an_answer_but_the_credit_limit_is_not():
    def broken(messages, turn):
        raise ValueError("busy")

    def spent(messages, turn):
        raise RunTimedOut("stopped to save credit")

    assert "could not be answered" in asked(ScriptedModel(scripts={"answerer": broken}))
    with pytest.raises(RunTimedOut):
        asked(ScriptedModel(scripts={"answerer": spent}))


def test_every_call_is_counted_once_inside_an_analyst(monkeypatch):
    """The run's credit limit watches through these callbacks."""
    monkeypatch.setitem(scripted.OTHERS, "You are an analyst", "outer")

    class Count(BaseCallbackHandler):
        n = 0

        def on_chat_model_start(self, *args, **kwargs):
            self.n += 1

    registry, kinds = library()
    m = model("It is 9.3 GW.", ("s3", "order book stands at 9.3 GW"))
    m.scripts["outer"] = lambda messages, turn: "done" if results(messages) else calls(("ask_documents", {"question": "How large?", "words": ["order book"]}))
    count = Count()
    agent = create_agent(m, knowledge_tools(m, registry, kinds, ("transcript",)), system_prompt="You are an analyst")
    state = agent.invoke({"messages": [{"role": "user", "content": "go"}]}, {"callbacks": [count]})
    assert "[s3]" in results(state["messages"])[0].text
    assert count.n == 3 and len(m.seen["answerer"]) == 1


def test_whole_pages_are_rationed():
    registry, kinds = library()
    _, open_page = knowledge_tools(model(), registry, kinds, ("annual_report", "transcript"))
    shown = [open_page.invoke({"page_id": "s3"}) for _ in range(4)]
    assert "order book" in shown[2] and "order book" not in shown[3]
    assert knowledge_tools(model(), registry, {}, ("shareholding",)) == [], "a company without documents"


def test_the_page_label_travels_with_every_passage_and_quote():
    registry = SourceRegistry()
    page = registry.add("https://a.example/ar.pdf#page=9", "Annual Report, FY26, page 9 (standalone accounts)")
    registry.add_passage(page, FILLER + "\nRevenue from operations 1,000 900")
    m = model("Sales were 1,000.", (page, "Revenue from operations 1,000 900"))
    log = []
    text = ask(m, registry, "Sales?", Knowledge(registry, {page: "annual_report"}).find(["revenue from operations"], ("annual_report",)), log)
    assert "standalone accounts" in text and "standalone accounts" in m.seen["answerer"][0][-1].text
    assert log == [{"question": "Sales?", "pages": [page], "result": "answered"}]


def test_a_long_report_does_not_crowd_out_the_call():
    registry, kinds = SourceRegistry(), {}
    for n in range(20):
        page = registry.add(f"https://a.example/ar.pdf#page={n}", f"Annual Report, page {n}")
        registry.add_passage(page, "Guidance and target, target and guidance, as the target says.")
        kinds[page] = "annual_report"
    call = registry.add("https://a.example/call.pdf#page=1", "Call, page 1")
    registry.add_passage(call, "We keep our guidance of 2,400 crore for the year. " + "Thank you all for joining. " * 20)
    kinds[call] = "transcript"
    found = Knowledge(registry, kinds).find(["guidance", "target"], ("annual_report", "transcript"))
    assert call in [p.page_id for p in found] and len(found) == 14


def rewording(first_words, second):
    """Finds nothing the first time and says what else to look for."""
    def play(messages, turn):
        if "geographical" in messages[-1].text:
            return calls(("Found", second))
        return calls(("Found", {"found": False, "answer": "", "quotes": [], "tryWords": first_words}))

    return ScriptedModel(scripts={"answerer": play})


def exports(m):
    registry, kinds = library()
    page = registry.add("https://a.example/ar.pdf#page=9", "Annual Report, FY26, page 9")
    registry.add_passage(page, "Primary geographical markets: India 5,033 and Germany 126.")
    kinds[page] = "annual_report"
    log = []
    tools = {t.name: t for t in knowledge_tools(m, registry, kinds, ("annual_report",), log=log)}
    return tools["ask_documents"].invoke({"question": "Where are its buyers?", "words": ["thanked every employee"]}), log


def test_when_the_companys_wording_differs_the_search_is_tried_again_with_the_readers_words():
    m = rewording(["geographical markets"], {"found": True, "answer": "Germany was 126.", "quotes": [{"pageId": "s4", "text": "India 5,033 and Germany 126"}]})
    text, log = exports(m)
    assert "Germany 126" in text and len(m.seen["answerer"]) == 2
    assert "thanked every" not in m.seen["answerer"][1][-1].text.split("Passages:")[1], "passages already read are not paid for again"
    assert log[0]["result"] == "answered" and log[0]["again"] == ["geographical markets"] and "s4" in log[0]["pages"]


def test_it_is_tried_again_only_once_and_not_without_new_passages():
    m = rewording(["geographical markets"], {"found": False, "answer": "", "quotes": [], "tryWords": ["dividend"]})
    text, log = exports(m)
    assert "not in the passages" in text and "s4" in text and len(m.seen["answerer"]) == 2
    m = rewording(["zebra"], {})
    text, _ = exports(m)
    assert "not in the passages" in text and len(m.seen["answerer"]) == 1


def one_page(text, more=()):
    registry, kinds = SourceRegistry(), {}
    for n, t in enumerate([text, *more], 1):
        page = registry.add(f"https://a.example/ar.pdf#page={n}", f"Annual Report, page {n}")
        registry.add_passage(page, t)
        kinds[page] = "annual_report"
    return registry, kinds


def ask_tool(m, registry, kinds, log=None):
    return {t.name: t for t in knowledge_tools(m, registry, kinds, ("annual_report",), log=log)}["ask_documents"]


def test_the_reader_sees_the_whole_page_around_the_best_passages_once():
    """A paid run named a land sale as the largest dealing: the larger row was in the part of the table it was not shown."""
    table = "Products to Solar Systems 3,637.97\n" + "Remuneration to one director 5.73\n" * 90 + "Sale of land, a relative 1,120.00"
    registry, kinds = one_page(table)
    m = model("Land was sold.", ("s1", "Sale of land, a relative 1,120.00"))
    ask_tool(m, registry, kinds).invoke({"question": "Which land was sold?", "words": ["sale of land"]})
    sent = m.seen["answerer"][0][-1].text
    assert sent.count("3,637.97") == 1 and sent.count("1,120.00") == 1


def test_a_very_long_page_is_still_shown_in_parts():
    registry, kinds = one_page("order book 9.3 GW\n" + "Other words fill this page up.\n" * 2000)
    m = model("It is 9.3 GW.", ("s1", "order book 9.3 GW"))
    ask_tool(m, registry, kinds).invoke({"question": "Orders?", "words": ["order book"]})
    assert len(m.seen["answerer"][0][-1].text) < 15 * 1500


def test_a_heading_quoted_for_a_figure_is_no_answer_and_the_search_goes_on():
    registry, kinds = one_page("Asset quality by segment", ["Gross stage 3 stood at 0.9% in March."])

    def play(messages, turn):
        if "stage 3 stood" in messages[-1].text:
            return calls(("Found", {"found": True, "answer": "It was 0.9%.", "quotes": [{"pageId": "s2", "text": "Gross stage 3 stood at 0.9%"}]}))
        return calls(("Found", {"found": True, "answer": "It was 2.4%.", "quotes": [{"pageId": "s1", "text": "Asset quality by segment"}], "tryWords": ["gross stage 3"]}))

    text = ask_tool(ScriptedModel(scripts={"answerer": play}), registry, kinds).invoke({"question": "Bad loans?", "words": ["asset quality"]})
    assert "0.9%" in text and "Asset quality by segment" not in text


def test_what_the_first_search_found_of_the_answer_is_there_for_the_second():
    registry, kinds = one_page("Profit before tax was 1,337.", ["Net cash from operating activities was 200."])

    def play(messages, turn):
        if "Net cash" in messages[-1].text:
            return calls(("Found", {"found": True, "answer": "200 against 1,337.", "quotes": [{"pageId": "s1", "text": "Profit before tax was 1,337"}, {"pageId": "s2", "text": "operating activities was 200"}]}))
        return calls(("Found", {"found": False, "answer": "", "quotes": [{"pageId": "s1", "text": "Profit before tax was 1,337"}], "tryWords": ["net cash from operating activities"]}))

    text = ask_tool(ScriptedModel(scripts={"answerer": play}), registry, kinds).invoke({"question": "Did earnings become money?", "words": ["profit before tax"]})
    assert "200 against 1,337" in text


@pytest.mark.parametrize("answer", ["Yes, a clean opinion for the year ended 31 March 2026.", "Yes, clean for FY26 as at March 31, 2026.", "Yes, as said in Q2 FY27."])
def test_a_date_in_the_answer_does_not_make_it_a_missing_figure(answer):
    registry, kinds = one_page("The accounts give a true and fair view of the affairs.")
    log = []
    m = model(answer, ("s1", "give a true and fair view"))
    text = ask_tool(m, registry, kinds, log).invoke({"question": "Clean opinion?", "words": ["true and fair view"]})
    assert "true and fair view" in text and log[0]["result"] in ("answered", "quotes only")


def test_the_log_keeps_quotes_that_were_refused():
    registry, kinds = one_page("The order book is large.")
    log = []
    ask_tool(model("It is 12 GW.", ("s1", "order book of 12 GW")), registry, kinds, log).invoke({"question": "Orders?", "words": ["order book"]})
    assert log[0]["refused"] == [{"answer": "It is 12 GW.", "quotes": [["s1", "order book of 12 GW"]]}]


def test_a_date_that_is_not_on_the_page_still_drops_the_wording():
    registry, kinds = one_page("As at 31 March 2026 the order book was 9.3 GW, a record for us.")
    tool = lambda answer: ask_tool(model(answer, ("s1", "the order book was 9.3 GW")), registry, kinds).invoke({"question": "Orders?", "words": ["order book"]})
    assert "It was 9.3 GW on 31 March 2026." in tool("It was 9.3 GW on 31 March 2026.")
    assert "2024" not in tool("It was 9.3 GW on 31 March 2024.")


def test_newer_models_get_the_built_in_answer_format():
    """Sonnet 5.6 refuses a forced tool call; Haiku takes it."""
    from types import SimpleNamespace

    from langchain.agents.structured_output import ProviderStrategy, ToolStrategy

    from picks_agent.knowledge import answer_format
    assert isinstance(answer_format(SimpleNamespace(model="claude-sonnet-5-6")), ProviderStrategy)
    assert isinstance(answer_format(SimpleNamespace(model="claude-haiku-5-5")), ToolStrategy)
    assert isinstance(answer_format(object()), ToolStrategy)


def test_a_question_already_answered_is_not_paid_for_again():
    registry, kinds = one_page("The order book is 9.3 GW, to be delivered over two years.")
    m = model("It is 9.3 GW.", ("s1", "order book is 9.3 GW"))
    earlier = Asked()
    tools = {t.name: t for t in knowledge_tools(m, registry, kinds, ("annual_report",), earlier=earlier)}
    asks = lambda q: tools["ask_documents"].invoke({"question": q, "words": ["order book"]})
    asks("How large is the order book and when will it be delivered?")
    again = asks("When will the order book be delivered, and how large is it now?")
    assert len(m.seen["answerer"]) == 1 and "9.3 GW" in again and "already asked" in again
    asks("How many people work for the order department and book travel?")
    assert len(m.seen["answerer"]) == 2, "a few shared words are not the same question"


def test_an_unanswered_question_may_be_asked_again_and_other_documents_too():
    earlier = Asked()
    earlier.add("How large is the order book and its delivery?", ("transcript",), "not there", "not found")
    assert earlier.same("How large is the order book and its delivery?", ("transcript",)) is None
    earlier.add("How large is the order book and its delivery?", ("transcript",), "9 GW", "answered")
    assert earlier.same("How large is the order book and its delivery?", ("annual_report",)) is None
    assert earlier.same("How large is the order book and its delivery?", ("transcript",)) == "9 GW"


def test_a_standing_check_answers_every_later_question_on_its_subject():
    earlier = Asked()
    earlier.add("Pledge?", ("annual_report",), "None was found.", "not found", about=r"pledg|encumber")
    for q in ("Are any shares held by promoters pledged, and what percentage?", "Is there an encumbered holding in note 16?"):
        assert earlier.same(q, ("transcript",)) == "None was found."
    assert earlier.same("What is the order book?", ("annual_report",)) is None


def accounts(standalone=14, consolidated=2):
    """Notes in both sets of accounts read almost the same, and the parent's come out first."""
    registry, kinds = SourceRegistry(), {}
    for n in range(1, standalone + consolidated + 1):
        basis = "standalone" if n <= standalone else "consolidated"
        page = registry.add(f"https://a.example/ar.pdf#page={n}", f"Annual Report, FY26, page {n} ({basis} accounts)")
        registry.add_passage(page, f"Revenue from operations {n}00.5" + (" revenue from operations" * 3 if basis == "standalone" else f" {FILLER}"))
        kinds[page] = "annual_report"
    return registry, kinds


def test_the_groups_accounts_are_shown_even_when_the_parents_match_better():
    found = Knowledge(*accounts()).find(["revenue from operations"], ("annual_report",))
    assert sum("(consolidated accounts)" in p.title for p in found) >= 2 and len(found) <= 14


def test_an_answer_from_the_parents_accounts_alone_says_so():
    registry, kinds = accounts()
    passages = Knowledge(registry, kinds).find(["revenue from operations"], ("annual_report",))
    alone = ask(model("It was 100.5.", ("s1", "Revenue from operations 100.5")), registry, "What was revenue?", passages)
    group = ask(model("It was 1500.5.", ("s15", "Revenue from operations 1500.5")), registry, "What was revenue?", passages)
    assert "parent company alone" in alone and "parent company alone" not in group
    registry, kinds = accounts(consolidated=0)
    only = ask(model("It was 100.5.", ("s1", "Revenue from operations 100.5")), registry, "What was revenue?", Knowledge(registry, kinds).find(["revenue"], ("annual_report",)))
    assert "parent company alone" not in only, "a company without subsidiaries has no other accounts"


def test_quotes_from_the_groups_accounts_come_first():
    registry, kinds = accounts()
    text = ask(model("100.5 and 1500.5.", ("s1", "Revenue from operations 100.5"), ("s15", "Revenue from operations 1500.5")), registry, "Revenue?", Knowledge(registry, kinds).find(["revenue from operations"], ("annual_report",)))
    assert text.index("[s15]") < text.index("[s1]")


def test_wording_that_is_left_out_is_logged_with_its_reason():
    log = []
    registry, kinds = library()
    text = ask(model("It is 9.3 GW, worth 88 crore.", ("s3", "Our order book stands at 9.3 GW")), registry, "Order book?", Knowledge(registry, kinds).find(["order book"], ("transcript",)), log)
    assert "88" not in text and log[0]["result"] == "quotes only"
    assert log[0]["leftOut"] == {"answer": "It is 9.3 GW, worth 88 crore.", "notInQuotes": [88.0]}


NOTE = "NOTE 17A. ASSETS HELD FOR SALE\nProperties taken over from borrowers 23.90\nTerm loan of INR 16,215.00 Lakhs from IREDA for the module plant\nTerm loan of INR 43,500.00 Lakhs from IREDA for the cell plant"


def told(answer, *quotes, text=NOTE):
    registry, kinds = one_page(text)
    log = []
    m = model(answer, *(("s1", q) for q in quotes))
    return ask(m, registry, "What loans are there?", Knowledge(registry, kinds).find(["term loan", "properties", "margin"], ("annual_report",)), log), log[0]


def test_a_figure_the_reader_did_not_quote_is_quoted_by_code_when_its_page_has_it():
    """In a paid run 14 of 17 good answers lost their wording because one more figure was not quoted."""
    text, log = told("IREDA gave a term loan of INR 43,500.00 lakhs and one of INR 16,215.00 lakhs.", "Term loan of INR 43,500.00 Lakhs from IREDA")
    assert log["result"] == "answered" and "one of INR 16,215.00" in text
    assert '"Term loan of INR 16,215.00 Lakhs from IREDA for the module plant"' in text


def test_a_line_about_something_else_does_not_prove_a_figure():
    text, log = told("IREDA lent INR 43,500.00 lakhs and dividends were 23.90.", "Term loan of INR 43,500.00 Lakhs from IREDA")
    assert log["result"] == "quotes only" and "dividends" not in text


def test_only_the_sentence_with_a_worked_out_figure_is_left_out():
    text, log = told("The term loan is INR 43,500.00 lakhs, says Mr. Rao. That is roughly 0.3 of the total.", "Term loan of INR 43,500.00 Lakhs from IREDA")
    assert log["result"] == "answered in part" and "says Mr. Rao." in text and "0.3" not in text
    assert "left out" in text and log["leftOut"]["notInQuotes"] == [0.3]


@pytest.mark.parametrize("extra", ["see Note 17A", "under Section 188(1)", "in Form AOC-2", "for M10R cells"])
def test_the_number_of_a_note_or_a_law_is_not_a_figure(extra):
    text, log = told(f"The term loan is INR 43,500.00 lakhs, {extra}.", "Term loan of INR 43,500.00 Lakhs from IREDA")
    assert log["result"] == "answered" and extra in text


def test_an_invented_quote_is_still_refused_even_if_the_figure_is_on_the_page():
    text, log = told("The term loan is INR 43,500.00 lakhs.", "The company borrowed heavily from everyone")
    assert log["result"] == "not proved" and "43,500" not in text


def test_an_answer_from_the_parent_alone_is_asked_again_of_the_groups_pages():
    registry, kinds = accounts()

    def play(messages, turn):
        shown = messages[-1].text
        page, figure = ("s1", "100.5") if "(standalone accounts)" in shown else ("s15", "1500.5")
        return calls(("Found", {"found": True, "answer": f"It was {figure}.", "quotes": [{"pageId": page, "text": f"Revenue from operations {figure}"}]}))

    m, log = ScriptedModel(scripts={"answerer": play}), []
    text = ask_tool(m, registry, kinds, log).invoke({"question": "What was it?", "words": ["revenue from operations"]})
    assert "1500.5" in text and "parent company alone" not in text and len(m.seen["answerer"]) == 2 and "s15" in log[0]["pages"]


def test_when_the_groups_pages_do_not_answer_the_parents_answer_stays():
    registry, kinds = accounts()

    def play(messages, turn):
        if "(standalone accounts)" in messages[-1].text:
            return calls(("Found", {"found": True, "answer": "It was 100.5.", "quotes": [{"pageId": "s1", "text": "Revenue from operations 100.5"}]}))
        return calls(("Found", {"found": False}))

    m = ScriptedModel(scripts={"answerer": play})
    text = ask_tool(m, registry, kinds).invoke({"question": "What was it?", "words": ["revenue from operations"]})
    assert "It was 100.5." in text and "parent company alone" in text and len(m.seen["answerer"]) == 2


def test_one_line_that_has_all_the_missing_figures_is_added_once_and_before_a_chance_match():
    page = "Silver use for each cell and customers: module utilization is about 60%\nabout 220 milligrams. Today, we are using around 60 milligrams to 65 milligrams\nMargin can be maintained even at lower prices"
    text, log = told("Margin can be maintained, as silver use for each cell fell from 220 milligrams to 60-65 milligrams.", "Margin can be maintained even at lower prices", text=page)
    assert log["result"] == "answered" and text.count("Today, we are using") == 1 and "utilization" not in text


def spread(*texts):
    from picks_agent.guards import _named
    registry = SourceRegistry()
    for n, text in enumerate(texts, 1):
        registry.add_passage(registry.add(f"https://a.example/{n}", f"Page {n}"), text)
    base = Knowledge(registry, {f"s{n}": "web" for n in range(1, len(texts) + 1)})
    return [p.page_id for p in base.spread(["order book"], "", ("web",), _named("Alpha Finance Limited"), 3)]


def test_a_long_page_does_not_take_every_place():
    long = "\n".join(["Alpha Finance order book order book 5 crore " + "word " * 60] * 20)
    assert set(spread(long, "Alpha Finance order book 7 crore " + "other " * 200, "Alpha Finance order book 9 crore " + "thing " * 200)) == {"s1", "s2", "s3"}


def test_a_page_that_names_the_company_and_gives_a_figure_comes_first():
    assert spread("The order book is large.", "Beta order book is Rs 90 crore.", "Alpha Finance order book is Rs 70 crore.")[0] == "s3"


def test_a_page_without_the_name_or_a_figure_is_lowered_and_not_dropped():
    assert set(spread("The order book is large.", "Alpha Finance order book is Rs 70 crore.")) == {"s1", "s2"}


def test_a_companys_own_report_need_not_name_it_on_every_page():
    """The name rule pushed the cash flow statement below other pages: right page shown fell from 9 of 9 to 5 of 9."""
    from picks_agent.guards import _named
    registry = SourceRegistry()
    for n, text in enumerate(["Cash flow statement: net cash 90 crore, net cash 80 crore.", "Alpha Finance has net cash of 5 crore and a great many other things to say about its business this year."], 1):
        registry.add_passage(registry.add(f"https://a.example/{n}", f"Page {n}"), text)
    base = Knowledge(registry, {"s1": "annual_report", "s2": "annual_report"})
    assert base.spread(["net cash"], "", ("annual_report",), _named("Alpha Finance Limited"), 2)[0].page_id == "s1"


def two_kinds():
    """What is asked for is in the annual report, and only the call is in this analyst's own list."""
    registry, kinds = SourceRegistry(), {}
    for n, (kind, text) in enumerate([("transcript", "We thank everyone for joining and expect a good year ahead."), ("annual_report", "The consolidated order book stood at 1,336 crore on 31 March 2026.")], 1):
        page = registry.add(f"https://a.example/{kind}.pdf#page={n}", f"{kind}, page {n}")
        registry.add_passage(page, text)
        kinds[page] = kind
    return registry, kinds


def finds_it_on_s2(messages, turn):
    if "[s2]" in messages[-1].text:
        return calls(("Found", {"found": True, "answer": "It was 1,336 crore.", "quotes": [{"pageId": "s2", "text": "order book stood at 1,336 crore"}]}))
    return calls(("Found", {"found": False, "tryWords": ["order book"]}))


def growth_tools(m, registry, kinds, log, mine=("transcript", "presentation")):
    return {t.name: t for t in knowledge_tools(m, registry, kinds, mine, log=log)}


def test_a_second_search_looks_in_every_document():
    """Zen Technologies, 29 Dec 2026: its order book was "not found", as the growth analyst could never open the annual report."""
    m, log = ScriptedModel(scripts={"answerer": finds_it_on_s2}), []
    tools = growth_tools(m, *two_kinds(), log)
    text = tools["ask_documents"].invoke({"question": "How large is the good order book?", "words": ["good year"]})
    assert "1,336 crore" in text and log[0]["result"] == "answered" and len(m.seen["answerer"]) == 2
    assert "1,336" in tools["open_page"].invoke({"page_id": "s2"}), "a page an answer came from can be opened"


def test_a_document_named_in_the_question_is_searched_at_once():
    m, log = ScriptedModel(scripts={"answerer": finds_it_on_s2}), []
    growth_tools(m, *two_kinds(), log)["ask_documents"].invoke({"question": "What order book does the annual report give?", "words": ["order book"], "kind": "transcript"})
    assert len(m.seen["answerer"]) == 1 and log[0]["result"] == "answered"


def test_an_analyst_without_its_own_documents_reads_the_others():
    """Only the annual report must be added, and then the growth analyst had no documents at all."""
    registry, kinds = two_kinds()
    del kinds["s1"]
    m, log = ScriptedModel(scripts={"answerer": finds_it_on_s2}), []
    growth_tools(m, registry, kinds, log)["ask_documents"].invoke({"question": "How large is it?", "words": ["order book"]})
    assert log[0]["result"] == "answered"
    assert knowledge_tools(m, registry, kinds, ()) == [], "one that is given no documents still gets none"


def test_one_page_cannot_take_more_than_two_places():
    registry, kinds = one_page("\n".join(["order book order book " + "word " * 60] * 60), ["order book " + "other " * 250] * 13)
    found = [p.page_id for p in Knowledge(registry, kinds).find(["order book"], ("annual_report",))]
    assert found.count("s1") == 2 and len(set(found)) == 13


SPLIT = "By July 2026 the company was taking the combined order book visibility to over\nRs. 9,600 crore.\nIt also won a new agreement with its largest customer"


def test_a_sentence_the_pdf_broke_over_two_lines_still_proves_its_figure():
    text, log = told("The combined order book visibility is over Rs. 9,600 crore.", "won a new agreement with its largest customer", text=SPLIT + "\nmargin")
    assert log["result"] == "answered" and "9,600 crore" in text


@pytest.mark.parametrize("page", [
    "Inventories of finished goods | Mar-26: 500.00\nTrade receivables | Mar-26: 23.90\nterm loan margin",
    "Inventories of finished goods 500.00 410.00\n23.90 21.10\nterm loan margin",
    "Inventories of finished goods\n23.90\nterm loan margin",
])
def test_the_label_of_the_next_table_row_does_not_prove_a_figure(page):
    text, log = told("Inventories of finished goods were 23.90.", "Inventories of finished goods", text=page)
    assert log["result"] != "answered" and "were 23.90" not in text


@pytest.mark.parametrize("word", ["margin 48.37%", "declined 48.37%", "separate 48.37%"])
def test_a_word_that_starts_like_a_month_does_not_make_a_date(word):
    text, log = told(f"EBITDA {word} in the year.", f"EBITDA {word} in the year", text=f"EBITDA {word} in the year\nMargin notes")
    assert log["result"] == "answered" and "48.37%" in text


def test_a_short_year_is_proved_by_the_same_year_written_out():
    page = "The term loan was 500.00 crore on 31 March 2026"
    assert told("The FY26 term loan was 500.00 crore.", page, text=page)[1]["result"] == "answered"
    assert told("The FY25 term loan was 500.00 crore.", page, text=page)[1]["result"] != "answered"


def test_a_row_with_one_figure_does_not_borrow_the_label_above_it():
    page = "Inventories of finished goods 500.00\nTrade receivables 23.90\nterm loan margin"
    text, log = told("Inventories of finished goods were 23.90.", "Inventories of finished goods 500.00", text=page)
    assert "were 23.90" not in text


def test_a_word_such_as_during_is_not_a_shared_subject():
    page = "Options cancelled during the year 1,41,500 1,000\nmargin systems were deployed in the field"
    text, log = told("It shipped 1,000 systems during the operation.", "systems were deployed in the field", text=page)
    assert "shipped" not in text and "Options" not in text


def test_the_closing_step_still_reads_four_pages_whole():
    """Three cost it 3 of 100 figures: 271 graded answers in evals/retriever.py."""
    from picks_agent.closing import evidence
    long = "word " * 400
    registry, kinds = one_page(f"order book 5 crore {long} end of page 1", [f"order book {n} crore {long} end of page {n}" for n in range(2, 7)])
    shown = evidence(registry, Knowledge(registry, kinds), Knowledge(registry, {}), ["order book"], "", "Alpha Finance Limited")
    assert sum("crore word" in p.text and "end of page" in p.text for p in shown) == 4


SLIDE = "₹721 Cr\nQ3 FY26\n₹604 Cr\nQ2 FY26\nEBITDA\n+60% YoY\nHeadcount of the group"


def test_a_slide_figure_is_proved_by_its_name_on_the_next_lines_and_by_no_other_name():
    assert "₹604 Cr Q2 FY26 EBITDA" in told("EBITDA was ₹604 Cr.", "Consolidated highlights of the EBITDA", text=f"{SLIDE}\nConsolidated highlights of the EBITDA\nmargin")[0]
    text, log = told("Total income was ₹604 Cr.", "Consolidated highlights of the income", text=f"{SLIDE}\nConsolidated highlights of the income\nmargin")
    assert "was ₹604" not in text and log["result"] != "answered"


@pytest.mark.parametrize("said, stands", [
    ("Total expenses were 19,919.94 against 15,964.86, up 24.8%.", True),
    ("Total expenses were 19,919.94 against 15,964.86, up 3,955.08.", True),
    ("Total expenses were 19,919.94 against 15,964.86, up 31.2%.", False),
    ("Total expenses rose 24.8%.", False),  # nothing in the sentence to work it out from
])
def test_a_change_worked_out_from_printed_figures_stands_only_when_it_is_right(said, stands):
    line = "Total expenses | FY26: 19,919.94 | FY25: 15,964.86"
    assert (told(said, line, text=f"{line}\nmargin")[1]["result"] == "answered") is stands


def test_a_chart_value_without_a_name_proves_nothing():
    chart = "[Chart values; the file does not say what they measure] Q2 FY26: 115 | Q2 FY27: 129"
    text, log = told("Net profit was 129 crore against 115 crore.", "Q2 FY26: 115 | Q2 FY27: 129", text=f"{chart}\nNet Profit\nmargin")
    assert "Net profit was" not in text and log["result"] == "not proved"


def reader(*replies):
    """A reader that gives these answers in turn, and what it was asked."""
    asked, left = [], list(replies)

    def answer(model, registry, question, passages, notes):
        asked.append(question)
        return check(registry, passages, left.pop(0), notes)

    return answer, asked


def test_part_of_an_answer_is_kept_and_only_the_missing_part_is_asked_again(monkeypatch):
    registry = SourceRegistry()
    for n, text in enumerate(("Total income was 417.30 crore in the quarter", "Net profit was 173.30 crore in the quarter"), 1):
        registry.add_passage(registry.add(f"file:p{n}", f"Page {n}"), text)
    pages = [Passage(f"s{n}", f"Page {n}", registry.passage(f"s{n}")) for n in (1, 2)]
    first = Found(found=True, answer="Total income was 417.30 crore.", quotes=[{"pageId": "s1", "text": "Total income was 417.30 crore"}], missing="net profit", try_words=["net profit"])
    second = Found(found=True, answer="Net profit was 173.30 crore.", quotes=[{"pageId": "s2", "text": "Net profit was 173.30 crore"}])
    answer, asked = reader(first, second)
    monkeypatch.setattr(knowledge, "_ask", answer)
    log = []
    text = knowledge.ask(None, registry, "What were income and profit?", pages[:1], log, lambda words, read: pages[1:])
    assert "417.30" in text and "173.30" in text and asked[1].startswith("net profit") and log[0]["missingFound"] == "answered"
    # What was found stays when the second search finds nothing.
    answer, _ = reader(first, Found(found=False))
    monkeypatch.setattr(knowledge, "_ask", answer)
    text = knowledge.ask(None, registry, "What were income and profit?", pages[:1], log := [], lambda words, read: pages[1:])
    assert "417.30" in text and "Not in the pages read: net profit" in text and log[0]["result"] == "answered in part"


def test_when_nothing_is_found_the_closest_printed_lines_are_shown_and_an_invented_one_is_not():
    registry = SourceRegistry()
    registry.add_passage(registry.add("file:p1", "Page 1"), "Total income was 417.30 crore in the quarter")
    said = Found(found=False, quotes=[{"pageId": "s1", "text": "Total income was 417.30 crore"}, {"pageId": "s1", "text": "Total income was 999 crore"}])
    text, result, *_ = check(registry, [Passage("s1", "Page 1", registry.passage("s1"))], said, {})
    assert result == "not found" and "417.30" in text and "999" not in text and "may be about another period" in text


def test_a_reader_that_gives_no_answer_at_all_does_not_end_the_analyst(monkeypatch):
    class Silent:
        def invoke(self, _):
            return {"messages": [], "structured_response": None}

    monkeypatch.setattr(knowledge, "create_agent", lambda *a, **k: Silent())
    registry, kinds = one_page(NOTE)
    text = ask(model("x"), registry, "What loans?", Knowledge(registry, kinds).find(["term loan"], ("annual_report",)), log := [])
    assert "could not be answered just now" in text and log[0]["result"].startswith("failed")


def test_a_row_of_sales_proves_revenue_and_a_row_of_pat_proves_profit():
    table = "Sales | Q2 FY27: 345.13 | Q2 FY26: 173.57\nPAT | Q2 FY27: 89.54 | Q2 FY26: 59.40\nOperational margin of the group"
    text, log = told("Revenue was 345.13. Profit after tax was 89.54.", "Sales | Q2 FY27: 345.13", text=table)
    assert "Revenue was 345.13" in text and "Profit after tax was 89.54" in text and log["result"] == "answered"
    assert "Revenue was 89.54" not in told("Revenue was 345.13. Revenue was 89.54.", "Sales | Q2 FY27: 345.13", text=table)[0]


def test_a_missing_detail_is_told_but_costs_no_second_search(monkeypatch):
    registry = SourceRegistry()
    registry.add_passage(registry.add("file:p1", "Page 1"), "Total income was 417.30 crore in the quarter")
    answer, asked = reader(Found(found=True, answer="Total income was 417.30 crore.", quotes=[{"pageId": "s1", "text": "Total income was 417.30 crore"}], missing="exact date of the results", try_words=["date"]))
    monkeypatch.setattr(knowledge, "_ask", answer)
    pages = [Passage("s1", "Page 1", registry.passage("s1"))]
    text = knowledge.ask(None, registry, "What was total income?", pages, log := [], lambda words, read: pages)
    assert len(asked) == 1 and log[0]["result"] == "answered" and "exact date" in text


NO_PLEDGE = "Pledging of shares by Promoter/Promoter Group: There has been no pledging of shares by the Promoter/Promoter Group."


@pytest.mark.parametrize("answer,quote,kept", [
    ("The promoters have pledged none of their shares. The share of the promoter holding pledged is nil (0).", NO_PLEDGE, True),
    ("The promoters have pledged 0 shares.", NO_PLEDGE, True),
    ("The promoters have pledged 4 shares.", NO_PLEDGE, False),
    ("Gross bad loans were 0% of advances.", NO_PLEDGE, False),  # a line that denies something else proves nothing
    ("The promoters have pledged 0 shares.", "Pledging of shares by Promoter/Promoter Group:", False),  # a heading denies nothing
])
def test_nought_is_proved_by_a_line_that_says_there_is_none(answer, quote, kept):
    """CDSL, 30 Dec 2026: a right answer was thrown away because no page prints the 0 in it."""
    registry = SourceRegistry()
    registry.add_passage(registry.add("https://a.example/ar.pdf#page=1", "Annual Report, FY26, page 1"), NO_PLEDGE)
    found = Found.model_validate({"found": True, "answer": answer, "quotes": [{"pageId": "s1", "text": quote}]})
    text, result, *_ = check(registry, [Passage("s1", "Annual Report, FY26, page 1", NO_PLEDGE)], found, {})
    assert (result == "answered") == kept, text


def _search(*texts):
    registry, kinds = SourceRegistry(), {}
    for n, text in enumerate(texts, 1):
        page = registry.add(f"https://a.example/ar.pdf#page={n}", f"Papers, page {n}")
        registry.add_passage(page, text)
        kinds[page] = "annual_report"
    base = Knowledge(registry, kinds)
    return lambda question: [p.page_id for p in base.find([question], ("annual_report",))]


@pytest.mark.parametrize("printed", ["Q2FY27", "Q2 FY'27", "Q2 FY2027", "Q2-2027", "Q2 FY27", "Q2 fiscal 2027"])
@pytest.mark.parametrize("asked", ["profit in Q2 FY27", "profit in the September 2026 quarter"])
def test_a_quarter_is_found_however_it_is_written(printed, asked):
    """Zen's slides print "Q2FY27" as one word, so no question about the quarter found them."""
    assert _search("Profit Q1 FY27 34 crore", "Profit Q4 FY26 40 crore", f"Highlights: profit {printed} 89 crore")(asked)[0] == "s3"


def test_a_year_is_one_word_however_it_is_written():
    from picks_agent.wording import plain_periods
    assert plain_periods("FY 2025-26, FY2026, FY'26 and fiscal 2026") == "FY26, FY26, FY26 and FY26"
    assert plain_periods("₹ 2,026 crore at 31 March 2026, plot Q2 20 acres") == "₹ 2,026 crore at 31 March 2026, plot Q2 20 acres"


def test_the_row_of_a_table_is_found_among_long_pages():
    talk = "The cost of power matters and fuel is a cost we watch. " * 12
    assert _search(talk, "Rent | FY26: 1.00\nPower and fuel | FY26: 110.75\nInsurance | FY26: 2.00" + "\nOther row of costs | FY26: 5.00" * 30)("power and fuel cost")[0] == "s2"


@pytest.mark.parametrize("asked,printed", [
    ("How much do customers still owe?", "trade receivables"), ("What was the electricity bill?", "power and fuel"),
    ("How much was paid in advance for new plant?", "capital advances"), ("How much half-finished stock is there?", "work-in-progress inventories"),
])
def test_everyday_words_bring_the_name_in_the_accounts(asked, printed):
    from picks_agent.wording import report_words
    assert printed in report_words([asked])
