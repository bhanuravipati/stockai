"""What an answer missed on a page the team had read. Cases are from the paid runs on Capri Global, IIFL, Emmvee and Premier."""
import pytest
from sentiment_agent.contract import Answer
from sentiment_agent.sources import SourceRegistry

from picks_agent.guards import finish
from picks_agent.overlooked import add, later_figure as _later, notes, unseen_target

NAME, TODAY = "Alpha Finance Limited", "2026-12-23"
OLD = "Assets under management reached Rs 401 billion as on 30 June 2026 (Q1 FY27)."
NEW = "AUM grew 62% year-on-year to Rs. 43,878 crore, driven by gold loans."
PLAN = "The guidance of Rs 50,000 crore in AUM for FY27 remains intact, alongside a longer-term target of ₹1.25 lakh crore by 2030-31 (FY31)."
DENIED = "'ALPHA 2.0' is a tech plan with no five-year target, date or investment figure."


def later_figure(a, registry, name):
    return _later(a, registry, name, TODAY)


def pages(*rows):
    registry = SourceRegistry()
    for n, (title, text) in enumerate(rows, 1):
        registry.add_passage(registry.add(f"https://a.example/{n}", title), text)
    return registry


def answer(reason, qid="order_book", score=1, ids=("s1",)):
    return Answer(question_id=qid, score=score, reason=reason, source_ids=list(ids))


Q1, Q2 = "Alpha Finance Investor Presentation Q1 FY27", "Alpha Finance Ltd Q2 FY27 Earnings Call Highlights"


def test_a_later_loan_book_on_a_page_read_is_found():
    found = later_figure(answer(OLD), pages((Q1, OLD), (Q2, NEW)), NAME)
    assert found.page == "s2" and "43,878" in found.line


def test_an_order_book_in_gigawatts_too():
    registry = pages((Q1, "x"), (Q2, "Order book stood at approximately 10.4 GW."))
    assert later_figure(answer("The order book was 9.4 GW at 31 March 2026."), registry, NAME).page == "s2"


@pytest.mark.parametrize("reason,title,text", [
    ("AUM reached Rs 43,900 crore in Q2 FY27.", Q2, NEW),  # already the latest
    (f"{OLD} It was Rs 43,878 crore by September.", Q2, NEW),  # already said
    (OLD, Q2, "AUM guidance at approximately Rs. 50,000 crore."),  # a hope, not a figure reached
    (OLD, Q2, "Gold loan AUM rose to Rs 43,878 crore."),  # one part of the book
    (OLD, Q2, "Total AUM growth to ₹5,84,624 crore."),  # a website's misprint
    (OLD, "Alpha Finance news", NEW),  # nothing says when
    (OLD, "Beta Capital Q2 FY27 Earnings Call Highlights", NEW),  # another company
    (OLD, "Alpha Finance Annual Report FY26", NEW),  # earlier
    ("AUM is Rs 40,100 crore.", Q2, NEW),  # the answer gives no date to compare
])
def test_what_is_not_a_later_figure(reason, title, text):
    assert later_figure(answer(reason), pages((Q1, OLD), (title, text)), NAME) is None


def test_an_answer_that_denies_a_target_is_shown_the_one_on_a_page_read():
    found = unseen_target(answer(DENIED, "vision", 0), pages((Q1, "x"), ("Alpha Finance eyes growth", PLAN)), NAME, TODAY)
    assert found.page == "s2" and "FY31" in found.line


@pytest.mark.parametrize("reason,title,text", [
    ("Management targets Rs 1.25 lakh crore by FY31, but no funding figure is given.", "Alpha Finance eyes growth", PLAN),  # it has it
    ("Alpha plans to grow with technology.", "Alpha Finance eyes growth", PLAN),  # denies nothing
    (DENIED, "Alpha Finance eyes growth", "The guidance of reaching Rs 50,000 crore in AUM in FY27 remains intact."),  # this year is not long term
    (DENIED, "Alpha Finance annual report", "India targets a GDP of US$ 30 trillion by 2047."),
    (DENIED, "Alpha Finance presentation", "Nuclear power 100 GW target by 2047 with INR 200 Bn for reactors."),
    (DENIED, "Alpha Finance news", "AMNS India targets up to 30% share in automotive steel market by 2030."),
    (DENIED, "Alpha Finance news", "Beta Capital targets AUM of Rs 90,000 crore by FY31."),
])
def test_what_is_not_an_unseen_target(reason, title, text):
    assert unseen_target(answer(reason, "vision", 0), pages((Q1, "x"), (title, text)), NAME, TODAY) is None


def test_both_are_quoted_at_the_end_once_and_no_mark_goes_up():
    registry = pages((Q1, OLD), (Q2, NEW), ("Alpha Finance eyes growth", PLAN))
    once = finish([answer(OLD), answer(DENIED, "vision", 0)], registry, NAME, "Credit Services", (), TODAY)
    assert "A later figure is on a page read" in once[0].reason and once[0].source_ids == ["s1", "s2"]
    assert "But a page read does give a target" in once[1].reason and once[1].source_ids == ["s1", "s3"]
    assert [a.score for a in once] == [1, 0]
    assert finish(once, registry, NAME, "Credit Services", (), TODAY) == once


def test_blank_guidance_takes_the_companys_target_with_a_neutral_mark():
    blank = Answer(question_id="guidance", score=None, reason="", source_ids=[])
    [got] = finish([blank], pages(("Alpha Finance eyes growth", PLAN)), NAME, None, (), TODAY)
    assert got.score == 0 and got.source_ids == ["s1"] and "50,000 crore" in got.reason
    assert finish([blank], pages(("Alpha Finance news", "Shares fell.")), NAME, None, (), TODAY) == [blank]


@pytest.mark.parametrize("reason,text", [
    ("The order book was 9.4 GW at 30 June 2026.", "Alpha Finance posted a record order book and a 6 GW capacity expansion."),  # another thing's size
    (OLD, "FY27 AUM ~₹50,000 cr → on track"),  # the year is not over, so it is a target
])
def test_found_in_the_replay_and_not_later_figures(reason, text):
    assert later_figure(answer(reason), pages((Q1, "x"), (Q2, text)), NAME) is None


def test_the_nearest_guidance_is_taken_and_one_with_broken_figures_is_not():
    blank = Answer(question_id="guidance", score=None, reason="", source_ids=[])
    broken = "He reiterated the target of Rs. 65,000 crore AUM by FY28, with sustainable ROE of 1921% by FY28."
    assert add(blank, pages((Q2, broken)), NAME, TODAY) == blank
    assert add(blank, pages((Q2, broken), ("Alpha Finance plans", "Its goal is AUM of Rs 1 lakh crore by FY31."), ("Alpha Finance eyes growth", PLAN)), NAME, TODAY).source_ids == ["s3"]


def test_the_analyst_is_told_first():
    from picks_agent.overlooked import notes
    registry = pages((Q1, OLD), (Q2, NEW), ("Alpha Finance eyes growth", PLAN))
    assert "43,878" in notes(answer(OLD), registry, NAME, TODAY)[0] and "[s2]" in notes(answer(OLD), registry, NAME, TODAY)[0]
    assert "FY31" in notes(answer(DENIED, "vision", 0), registry, NAME, TODAY)[0]
    assert notes(answer("Profit rose.", "latest_results"), registry, NAME, TODAY) == []


# ---- found by the ten-company check of 23 December 2026 ----

SOLD = "Alpha Finance's FY26 bookings rose 3.14% to Rs 5,447 crore, while units booked fell 24.86% to 698."


@pytest.mark.parametrize("text", [
    "The Company has recorded booking value of Rs. 10,199.57 crores for H1FY27 as against Rs. 2,937.73 crores for H1FY26.",
    "For H1 FY27, booking value was ₹10,199.57 crore, compared with ₹2,937.73 crore in H1 FY26.",
])
def test_a_builders_later_bookings_are_found_though_the_period_is_shorter(text):
    """Oberoi Realty was judged on last year's bookings, when half of this year had already brought in twice as much."""
    assert "10,199.57" in later_figure(answer(SOLD), pages((Q1, "x"), ("Alpha Finance results", text)), NAME).line


@pytest.mark.parametrize("text", [
    "On July 6, 2026, Alpha Finance reported gross bookings of ₹8,109 crore for 'Three Sixty North'.",  # one project
    "For H1 FY26, booking value was ₹2,937.73 crore.",  # earlier
    "Bookings of ₹12,000 crore are expected in FY27.",  # a hope
])
def test_what_is_not_the_later_bookings_of_the_whole_company(text):
    assert later_figure(answer(SOLD), pages((Q1, "x"), ("Alpha Finance results", text)), NAME) is None


STALE = "Q3 (Oct-Dec 2025) net profit rose 39% to Rs 690 crore. The Q3 FY27 (Oct-Dec 2026) result was not found."
NEWER = "Alpha Finance recorded a net profit growth of 37.3% at Rs 788 crore for the quarter ended September 2026 (Q2FY27)."


def test_an_old_quarter_does_not_stand_when_a_page_has_a_newer_one():
    """Karur Vysya: last year's quarter was given and marked +2, while three other answers used the new one."""
    got = add(answer(STALE, "latest_results", 2), pages(("Alpha Finance Q3", STALE), ("Alpha Finance news", NEWER)), NAME, TODAY)
    assert got.reason.startswith(f'The latest quarter on a page read: "{NEWER}" Before that: ') and got.score == 1 and got.source_ids == ["s1", "s2"]


@pytest.mark.parametrize("reason,line", [
    ("Q2 FY27 net profit rose 37% to Rs 788 crore.", NEWER),  # already the latest
    (STALE, "Alpha Finance expects a net profit of Rs 900 crore in Q3 FY27."),  # a hope
    (STALE, "Alpha Finance will report its net profit for Q4 FY27 at Rs 5 crore."),  # not over yet
    (STALE, "Beta Capital posted a net profit of Rs 788 crore for Q2 FY27."),  # another company
    (STALE, "Alpha Finance opened 20 branches in Q2 FY27."),  # not results
])
def test_what_is_not_a_newer_quarter(reason, line):
    a = answer(reason, "latest_results", 2)
    assert add(a, pages(("Alpha Finance Q3", "x"), ("Business news", line)), NAME, TODAY) == a


BOOK = "The order book stood at Rs 68,717 crore on 1 October 2026."


def test_an_order_book_that_shrank_does_not_keep_a_good_mark():
    """BEL: +2 for a book that had fallen from Rs 73,882 crore in six months."""
    got = add(answer(BOOK, score=2), pages((Q2, BOOK), ("Alpha Finance Annual Report FY26", "The order book as on 1 April 2026 is around Rs 73,882 crore.")), NAME, TODAY)
    assert got.score == 0 and "73,882" in got.reason and got.source_ids == ["s1", "s2"]


@pytest.mark.parametrize("line,score", [
    ("The order book as on 1 April 2026 was around Rs 60,000 crore.", 2),  # it grew
    ("The order book as on 1 April 2023 was around Rs 73,882 crore.", 2),  # too long ago
    ("The order book as on 1 April 2026 is around Rs 73,882 crore.", -1),  # marked down already
])
def test_when_an_order_book_did_not_shrink_the_mark_stays(line, score):
    a = answer(BOOK, score=score)
    assert add(a, pages((Q2, BOOK), ("Alpha Finance Annual Report FY26", line)), NAME, TODAY) == a


def test_a_name_that_starts_with_the_is_still_known():
    """The Karur Vysya Bank Limited was looked for as "The Karur", so no page was ever about it."""
    line = "Alpha Finance posted a net profit of Rs 788 crore for the quarter ended September 2026."
    assert add(answer(STALE, "latest_results", 2), pages(("Q3", "x"), ("Business news", line)), "The Alpha Finance Limited", TODAY).source_ids == ["s1", "s2"]


def test_an_earlier_order_book_in_the_companys_own_report_is_found_across_a_line_end():
    registry = pages((Q2, BOOK))
    page = registry.add("https://a.example/ar.pdf#page=19", "Integrated Annual Report 2025-26, FY26, page 19")
    registry.add_passage(page, "The future is bright.\nOur total order book of ` 73,882 Crore as on\n1 April 2026 gives comfort.")
    got = add(answer(BOOK, score=2), registry, NAME, TODAY)
    assert got.score == 0 and "73,882" in got.reason and got.source_ids == ["s1", page]


def test_another_banks_profit_on_a_page_titled_with_the_companys_name_is_not_taken():
    """A site lists other companies' calls under the one asked for: Rs 622 crore was another bank's."""
    line = "Q2 FY27 was a steady quarter with 13% loan growth and PAT of INR 622 crores."
    a = answer(STALE, "latest_results", 2)
    assert add(a, pages(("Alpha Finance Q3", "x"), ("Alpha Finance Q2 FY27 Results", line)), NAME, TODAY) == a


# Coforge and Meesho, the paid run of 25 December 2026.
GREW = "Revenue was INR 61,708 Mn in Q2 FY27, up 53.6% YoY, and profit rose 56.5%."
ORGANIC = "Growth in organic constant currency was 3.8%, because the reported rise also reflects the consolidation of Encora."
BOUGHT = f"Revenue rose 53.6% from a year earlier. {ORGANIC}"


def last(reason, registry, qid="latest_results"):
    return add(answer(reason, qid, 2), registry, NAME, TODAY)


def test_growth_that_came_with_an_acquisition_is_shown_without_it():
    registry = pages((Q2, GREW), ("Alpha Finance share price", BOUGHT))
    got = last(GREW, registry)
    assert got.reason == f"{GREW} Not all of that growth is its own: without what it bought, growth was 3.8% though the page does not say against which period."
    assert got.source_ids == ["s1", "s2"] and got.score == 2 and add(got, registry, NAME, TODAY) == got
    assert "3.8%" in notes(answer(GREW, "latest_results"), registry, NAME, TODAY)[0]


def test_growth_on_the_quarter_before_is_not_set_beside_growth_on_the_year():
    """One page left out that the 3.8% is on the quarter before; the company's own release says so."""
    release = "Revenue rose 53.6% YoY. The 40.1% YoY growth, a 3.8% sequential organic cc growth, and eight large deals."  # and no word of the acquisition
    got = last(GREW, pages((Q2, GREW), ("Alpha Finance share price", BOUGHT), ("Alpha Finance release", release)))
    assert got.reason.endswith("growth was 3.8% against the quarter before.") and got.source_ids == ["s1", "s3"]


@pytest.mark.parametrize("reason,title,text", [
    (f"{GREW} Part of it came from the Encora acquisition.", "Alpha Finance news", BOUGHT),  # already said
    (GREW, "Alpha Finance news", f"{BOUGHT} Before that, organic growth was 5.2%."),  # which of the two?
    (GREW, "Alpha Finance news", "Revenue rose 53.6%. Organic growth was 50.1%."),  # no page says it bought anything
    (GREW, "Alpha Finance news", ORGANIC),  # nothing ties it to this quarter's growth
    (GREW, "Beta Capital news", BOUGHT),  # another company
    (GREW, "Alpha Finance news", "Revenue rose 53.6%. Jefferies expects organic growth of 14% a year."),  # a hope
    (GREW, "Alpha Finance news", "Revenue rose 53.6%. Organic growth was 53.6%."),  # all its own
    (GREW, "Alpha Finance news", "Revenue rose 53.6%. Sales of organic food rose 12% after it acquired a farm."),  # food
])
def test_growth_is_left_alone(reason, title, text):
    assert last(reason, pages((Q2, GREW), (title, text))).reason == reason


NOT_GIVEN = "Management did not give a GMV, NMV or order-count figure on the Q2 FY27 call."
GIVEN = "Orders placed rose 17 per cent to 819 million, while net merchandise value (NMV) increased 23 per cent to Rs 12,911 crore."


def test_a_figure_the_answer_says_was_not_given_is_quoted_from_the_page_that_has_it():
    registry = pages((Q2, "Festive sales were good."), ("Alpha Finance results", f"Loss narrowed in Q2 FY27. {GIVEN}"))
    got = last(NOT_GIVEN, registry, "order_book")
    assert got.reason == f'{NOT_GIVEN} But a page read does give it: "{GIVEN}"'
    assert got.source_ids == ["s1", "s2"] and add(got, registry, NAME, TODAY) == got
    assert "819 million" in notes(answer(NOT_GIVEN), registry, NAME, TODAY)[0]


@pytest.mark.parametrize("reason,title,text", [
    (NOT_GIVEN, "Alpha Finance results", f"Loss narrowed in Q1 FY27. {GIVEN}"),  # another quarter
    (NOT_GIVEN, "Alpha Finance results", f"Q2 FY27 was good. In Q1 FY27 NMV rose 23% to Rs 11,000 crore."),
    (NOT_GIVEN, "Beta Capital results", f"Loss narrowed in Q2 FY27. {GIVEN}"),  # another company
    (NOT_GIVEN, "Alpha Finance results", "In Q2 FY27 it expects NMV to reach Rs 15,000 crore."),  # a hope
    (NOT_GIVEN, "Alpha Finance results", "In Q2 FY27 server costs were 2% of NMV."),  # NMV only as a base
    ("Management did not give NMV.", "Alpha Finance results", f"Loss narrowed in Q2 FY27. {GIVEN}"),  # no period to match
    ("NMV rose 23% in Q2 FY27, not a surprise.", "Alpha Finance results", f"Q2 FY27 was good. {GIVEN}"),  # nothing is denied
])
def test_a_figure_not_given_is_left_alone(reason, title, text):
    assert last(reason, pages((Q2, "x"), (title, text)), "order_book").reason == reason


# ---- found by the paid run on car-parts companies of 25 December 2026 ----

CARS_GREW = "Q2 FY27 consolidated revenue was INR 7,655 crore, up 28.2% on the year."
INCLUDES = "The quarter's numbers include Beta Systems, which the company acquired as a wholly-owned subsidiary."


def test_growth_that_includes_a_company_it_bought_says_so_when_no_page_gives_the_rest():
    from picks_agent.overlooked import notes
    registry = pages(("Alpha Finance Q2 results", f"Revenue rose 28.2% to Rs 7,655 crore. {INCLUDES} Shares rose."))
    given = answer(CARS_GREW, "latest_results")
    got = add(given, registry, NAME, TODAY)
    assert got.reason.endswith(f'Not all of that growth is its own, and the growth without what it bought was not found: "{INCLUDES}"')
    assert got.score == given.score and add(got, registry, NAME, TODAY) == got
    assert INCLUDES in notes(given, registry, NAME, TODAY)[0]


@pytest.mark.parametrize("title,text", [
    ("Alpha Finance Q2 results", "Revenue rose 28.2%. Finance costs include Rs 23 crore for the acquisition of Beta Systems."),  # a cost, not sales
    ("Alpha Finance Q2 results", "Revenue rose 28.2%. One-offs included acquisition related items."),
    ("Alpha Finance Q2 results", "Revenue rose 28.2%. Will results include the acquisition of Beta?"),
    ("Alpha Finance Q2 results", "Revenue rose 28.2%. The results will include Beta once the acquisition closes."),  # not yet
    ("Alpha Finance results", f"Revenue rose 11.4%. {INCLUDES}"),  # another quarter's page
    ("Gamma results", f"Revenue rose 28.2%. {INCLUDES}"),  # another company
])
def test_what_does_not_show_bought_growth(title, text):
    given = answer(CARS_GREW, "latest_results")
    assert add(given, pages((title, text)), NAME, TODAY) == given
