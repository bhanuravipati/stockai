"""One figure without proof costs the aside it stands in, not the whole sentence; and what the reader is told about a page."""
import pytest
from sentiment_agent.sources import SourceRegistry

from picks_agent import knowledge as K

PAGE = (
    "Sales volume in the quarter was 38.2 million tonnes against 33.9 million tonnes a year earlier.\n"
    "Customer A share of revenue 15.12% and Customer B share of revenue 15.93%.\n"
    "Operating EBITDA per tonne was Rs. 974 in the quarter."
)


def passed_on(answer: str) -> str:
    registry = SourceRegistry("s")
    i = registry.add("https://a.example/1.pdf", "deck.pdf, Q2 FY27, page 5")
    registry.add_passage(i, PAGE)
    quotes = [{"pageId": i, "text": line} for line in PAGE.split("\n")]
    text = K.check(registry, [K.Passage(i, "deck.pdf, Q2 FY27, page 5", PAGE)], K.Found(found=True, answer=answer, quotes=quotes), {})[0]
    return text.split("\n[")[0]


@pytest.mark.parametrize("answer", [
    "Volume rose from 33.9 to 38.2 million tonnes, up 12.7% (the slide shows +12.9%).",
    "Volume rose from 33.9 to 38.2 million tonnes, up 13.8% year on year.",
])
def test_an_aside_without_proof_goes_alone(answer):
    text = passed_on(answer)
    assert "from 33.9 to 38.2 million tonnes" in text
    assert "12.9" not in text and "13.8" not in text
    assert "A part was left out" in text


@pytest.mark.parametrize("answer", [
    "Volume was 38.2 million tonnes and EBITDA per tonne was Rs. 991.",  # the wrong figure is the sentence's own
    "Volume was 38.2 million tonnes (excluding 4.4 million tonnes sold abroad).",  # the aside changes what the figure means
    "Volume did well (38.9 million tonnes).",  # nothing is left once it goes
])
def test_a_sentence_that_needs_the_figure_still_goes(answer):
    assert "million tonnes" not in passed_on(answer).replace(PAGE, "")


def test_shares_added_up_in_words_are_proved():
    assert "31.05%" in passed_on("Customer A gave 15.12% and Customer B 15.93%, together 31.05% of revenue.")
    assert "31.15%" not in passed_on("Customer A gave 15.12% and Customer B 15.93%, together 31.15% of revenue.")
    assert "31.05%" not in passed_on("Customer A gave 15.12%, Customer B 15.93%, and exports 31.05% of revenue.")


@pytest.mark.parametrize("title, shown", [
    ("call.pdf, Q3 FY26, page 7", "call.pdf, Q3 FY26 (October to December 2025), page 7"),
    ("call.pdf, Q4 FY26, page 7", "call.pdf, Q4 FY26 (January to March 2026), page 7"),
    ("deck.pdf, Q2 FY27, page 2 (consolidated accounts)", "deck.pdf, Q2 FY27 (July to September 2026), page 2 (consolidated accounts)"),
    ("report.pdf, FY26, page 7", "report.pdf, FY26, page 7"),
])
def test_the_reader_is_told_a_quarters_months(title, shown):
    assert K._with_months(title) == shown


@pytest.mark.parametrize("missing, question, worth", [
    ("Q2 FY26 revenue from operations (only total income growth of 38.2% is given in the call).", "What was revenue against a year earlier?", True),
    ("The fund business's own profit or loss.", "How large is the fund business, and is it profitable?", True),
    ("A breakdown of revenue by region.", "What was revenue?", False),
])
def test_a_main_fact_is_searched_for_again(missing, question, worth):
    assert K._worth_asking(missing, question) is worth


def test_a_short_page_is_read_whole_wherever_it_ranks():
    """A results table was cut in two, and only its lower half reached the reader."""
    registry, passages = SourceRegistry("s"), []
    sizes = [6000, 6000, 6000, K.SHORT_CHARS, K.SHORT_CHARS + 500]
    for n, size in enumerate(sizes, 1):
        i = registry.add(f"https://a.example/{n}.pdf", f"deck.pdf, Q2 FY27, page {n}")
        registry.add_passage(i, "x" * size)
        passages += [K.Passage(i, "t", "x" * 1000), K.Passage(i, "t", "x" * 900)]
    lengths = [len(p.text) for p in K.shown_to_reader(registry, passages)]
    assert lengths == [6000, 6000, 6000, K.SHORT_CHARS, 1000, 900]


@pytest.mark.parametrize("answer, stands", [
    ("Volume was 38.2 million tonnes in Q2 FY27 (July to September 2026).", True),  # as the page's title told the reader
    ("Volume was 38.2 million tonnes in July to September 2026.", True),
    ("Volume was 38.2 million tonnes in Q2 FY27 (July to September 2025).", False),
    ("Volume was 38.2 million tonnes in October to December 2026.", False),
])
def test_the_months_the_reader_was_told_are_proved(answer, stands):
    assert (answer in passed_on(answer)) is stands


def test_cutting_an_aside_leaves_the_space_after_it():
    assert "tonnes (from the deck)" in passed_on("Volume rose from 33.9 to 38.2 million tonnes, up 13.8% (from the deck).")
