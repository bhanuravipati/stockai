"""What code does to an objection before it is kept. Cases are from the five-company check."""
import pytest
from sentiment_agent.sources import SourceRegistry

from picks_agent.challenge import only_valuation, with_pages


def pages(*texts):
    registry = SourceRegistry()
    for n, text in enumerate(texts, 1):
        registry.add_passage(registry.add(f"https://a.example/{n}", f"Page {n}"), text)
    return registry


def test_the_page_that_has_the_figure_is_named():
    """Britannia: a share fall cited to the call summary, though another page had it."""
    registry = pages("Alpha revenue rose 16.6%.", "Alpha shares slid 4.20% to ₹5,570.00.", "Beta fell 4.2% to 5,570.")
    assert with_pages("The shares fell 4.2% to Rs 5,570.", ["s1"], registry, "Alpha Limited") == ["s1", "s2"]


@pytest.mark.parametrize("text", [
    "Revenue rose only 16.6%.",  # on its own page
    "Operating cash was Rs 12,610.56m.",  # on no page as written: the units were changed, so the checker decides
    "Volumes fell 3%.",  # one small figure stands on many pages by chance
])
def test_the_pages_stay_as_they_are(text):
    registry = pages("Alpha revenue rose 16.6%.", "Alpha opened 3 stores, or 3%.")
    assert with_pages(text, ["s1"], registry, "Alpha Limited") == ["s1"]


@pytest.mark.parametrize("text,want", [
    ("The stock trades at a P/E of 47.86 times; analysts' consensus target of Rs 495.06 implies a 17.97% gain.", True),
    ("The stock trades at a P/BV of 1.9 and PEG of 0.3. The share price was Rs 306.50 against a 52-week high of Rs 397.80.", True),
    ("The trailing P/E is about 36.29 against a 5-year median of 31.20.", False),
    ("It trades at a P/E of 46.25x against an industry average of 42x.", False),
    ("Net profit fell 36% while the P/E is 48.", False),
    ("Cash conversion is weak.", False),
    ("The share fell 5.7% in one day after the Supreme Court questioned steep mark-ups on medicines.", False),
    ("The target of INR 500 Bn AuM was raised to INR 650 Bn with no stated funding plan.", False),
])
def test_a_list_of_valuation_figures_is_not_an_objection(text, want):
    assert only_valuation(text) is want
