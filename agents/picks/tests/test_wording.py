"""Every company, and every person asking, has their own words. A glossary adds the ones reports print, without AI."""
import pytest
from sentiment_agent.sources import SourceRegistry

from picks_agent.knowledge import Knowledge
from picks_agent.wording import report_words

NOISE = "The company thanked its employees and partners for their support through the year and looks ahead with confidence. " * 12
# One line each as different kinds of company print it, and a question that shares no key word with it.
LINES = [
    ("Related party transactions and balances outstanding: Alpha Holdings Private Limited 210.5", "How much business is done with insiders?"),
    ("Gross Stage 3 assets (GNPA) stood at 1.2% of the book", "What share of loans has gone bad?"),
    ("Order book of 9.3 GW to be executed over two years", "How big is the backlog of unfilled contracts?"),
    ("Claims against the Group not acknowledged as debts 512.4", "Is the company facing lawsuits or tax demands?"),
    ("Trade receivables ageing: more than 3 years 14.2", "How much money do buyers still owe it?"),
    ("Inventories of finished goods 1,204.9", "Is unsold stock piling up?"),
    ("Capital work-in-progress 3,310.0", "How much is being spent on new factories?"),
    ("Unhedged foreign currency exposure USD 12.4", "Would a weaker rupee hurt it?"),
    ("Top five clients contributed 12.9 of revenue", "Does it depend on one big buyer?"),
    ("LTM attrition 13.1", "Are people quitting?"),
]


@pytest.mark.parametrize("line,question", LINES)
def test_an_everyday_question_finds_the_line_as_the_report_prints_it(line, question):
    registry, kinds = SourceRegistry(), {}
    for n, text in enumerate([NOISE + question.replace("?", " is a question many ask.")] * 10 + [other for other, _ in LINES if other != line] + [line], 1):
        page = registry.add(f"https://a.example/ar.pdf#page={n}", f"Annual Report, FY26, page {n}")
        registry.add_passage(page, text)
        kinds[page] = "annual_report"
    found = Knowledge(registry, kinds).find([question], ("annual_report",))
    assert any(line in p.text for p in found)


def test_a_question_in_the_reports_own_words_or_on_nothing_known_adds_nothing_odd():
    assert report_words(["What colour is the logo?"]) == []
    assert len(report_words(["insiders, lawsuits, backlog, bad loans, exports, dividends, attrition and new factories"])) <= 4
