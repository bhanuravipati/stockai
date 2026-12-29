"""A date or a note's number says when and where, not how much. Answers lost true sentences to them, so these are proved in
the forms a page may print; a date the document does not support is still refused."""
import pytest
from sentiment_agent.sources import SourceRegistry

from picks_agent import knowledge as K

COVER = "Transcript of the call held on October 29, 2026 with investors. Accounts at March 31, 2024 were restated."
PAGE = (
    "The final dividend recommended for the year is Rs. 12.75 per equity share of face value Rs. 10.\n"
    "During the year the company paid a final dividend of Rs. 12.50 per share declared for the year ended March 31, 2025.\n"
    "We still aim for an EBITDA of INR1,400 per tonne at exit March '28 and see it again in F '28."
)


def proved(answer: str, page: str = PAGE, title: str = "call.pdf, Q2 FY27, page 5") -> bool:
    """Whether the sentence is passed on whole."""
    registry = SourceRegistry("s")
    for n, (name, text) in enumerate(((title.replace("page 5", "page 1"), COVER), (title, page), ("other.pdf, FY26, page 9", "Held on October 30, 2026.")), 1):
        registry.add_passage(registry.add(f"https://a.example/{n}.pdf", name), text)
    i = next(s.id for s in registry.all() if s.title == title)
    quotes = [{"pageId": i, "text": line} for line in page.split("\n")]
    notes: dict = {}
    K.check(registry, [K.Passage(i, title, page)], K.Found(found=True, answer=answer, quotes=quotes), notes)
    return "leftOut" not in notes and "refused" not in notes


@pytest.mark.parametrize("answer", [
    "The dividend for FY 2024-25 was Rs. 12.50 per share.",  # the page prints the year's last day
    "On 30 September 2026 the final dividend was Rs. 12.75.",  # the last day of the title's Q2 FY27
    "On the call of October 29, 2026 it aimed for INR1,400 per tonne.",  # printed on the call's first page
    "It aims for INR1,400 per tonne by March 2028.",  # the page prints March '28
    "It aims for INR1,400 per tonne and will see it again in F'28.",
    "The dividend was Rs. 12.50 (Note 36.3).",
    "The dividend was Rs. 12.50 (note 39(c), page 240, slide 7).",
])
def test_a_date_or_a_reference_costs_no_true_sentence(answer):
    assert proved(answer)


@pytest.mark.parametrize("answer", [
    "The dividend for FY 2022-23 was Rs. 12.50 per share.",
    "On 31 December 2026 the final dividend was Rs. 12.75.",
    "On 30 September 2024 the final dividend was Rs. 12.75.",
    "On the call of October 30, 2026 it aimed for INR1,400 per tonne.",  # only another document prints that day
    "At 31 March 2024 the dividend was Rs. 12.50.",  # another page's balance date
    "It aims for INR1,400 per tonne by March 2029.",
    "It aims for INR1,400 per tonne and will see it again in F'29.",
])
def test_a_date_the_document_does_not_support_is_still_refused(answer):
    assert not proved(answer)


@pytest.mark.parametrize("answer", [
    "The dividend was Rs. 12.50 and the report notes 264.29 million users.",
    "The dividend was Rs. 12.50 and the report notes 264 million users.",
    "The dividend was Rs. 12.50 and stage 3 loans were 2.4%.",
    "The dividend was Rs. 12.50 and the page 5.5% growth.",
    "The dividend was Rs. 12.50 and it forms 1,250 crore.",
])
def test_an_amount_after_such_a_word_is_still_an_amount(answer):
    assert not proved(answer)
