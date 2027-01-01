"""What an answer must hold when a page of the company's own documents has it. Found and quoted by code, no AI."""
import pytest
from sentiment_agent.contract import Answer
from sentiment_agent.sources import SourceRegistry

from picks_agent import guards
from picks_agent.musts import add, no_pledge, notes

NONE_PLEDGED = "s. Pledging of shares by Promoter/Promoter Group:\nThere has been no pledging of shares by the\nPromoter/Promoter Group.\nOTHER DISCLOSURES:"
NO_DEALINGS = "There are no materially significant related party transactions\nmade by the Company which may have potential conflict. The policy is on the website."
CLEAN = "Both audit opinions for FY26 are clean (unmodified)."


def pages(*texts, kind="annual_report"):
    registry, kinds = SourceRegistry(), {}
    for n, text in enumerate(texts, 1):
        page = registry.add(f"https://a.example/ar.pdf#page={n}", f"Annual Report, FY26, page {n}")
        registry.add_passage(page, text)
        kinds[page] = kind
    return registry, kinds


def governance(reason, score=0):
    return Answer(question_id="governance", score=score, reason=reason, source_ids=["s1"])


@pytest.mark.parametrize("text", [
    NONE_PLEDGED,
    "No pledge has been created over the equity shares held by the Promoters as on March 31, 2026, and a declaration was filed.",
    "None of the Equity Shares held by our Promoters are pledged or otherwise encumbered.",
    "5 Whether any shares held by promoters are pledge or otherwise encumbered? No",
    "7 Whether any shares held by promoters are encumbered under 'Pledge'? No No",
])
def test_the_ways_reports_say_that_nothing_is_pledged(text):
    found = no_pledge(*pages("Our year.", text))
    assert found and found.page == "s2"


@pytest.mark.parametrize("texts", [
    ("Refer note 16 for the equity shares pledged as security by promoters of the company.",),
    ("5 Whether any shares held by promoters are pledge or otherwise encumbered? Yes",),
    ("No pledge has been created over the shares of the subsidiary.",),  # not the promoters'
    (NONE_PLEDGED, "Whether any shares held by promoters are encumbered under 'Pledge'? Yes"),  # two papers that disagree
])
def test_anything_less_clear_is_left_to_the_reader(texts):
    assert no_pledge(*pages(*texts)) is None


def test_a_web_page_is_not_the_companys_own_word():
    registry, _ = pages(NONE_PLEDGED)
    assert no_pledge(registry, {}) is None


def test_the_unknown_is_replaced_by_what_the_report_says():
    """CDSL, 30 Dec 2026: the answer called both unknown while one page of the report settled both."""
    registry, kinds = pages(CLEAN, f"{NONE_PLEDGED}\n{NO_DEALINGS}")
    got = add(governance(f"{CLEAN} Promoter share pledges and related-party dealings remain unknown."), registry, kinds)
    assert got.reason.startswith(CLEAN) and "unknown" not in got.reason
    assert "no pledging of shares by the Promoter/Promoter Group" in got.reason and "no materially significant related party transactions" in got.reason
    assert got.source_ids == ["s1", "s2"] and got.score == 0
    assert add(got, registry, kinds) == got, "safe to repeat"


def test_what_is_still_unknown_stays_said():
    registry, kinds = pages(CLEAN, NONE_PLEDGED)
    got = add(governance(f"{CLEAN} Promoter share pledges and related-party dealings remain unknown."), registry, kinds)
    assert "related-party dealings remain unknown" in got.reason.lower() and "no pledging of shares" in got.reason


def test_an_answer_that_has_it_and_a_blank_one_are_left_alone():
    registry, kinds = pages(CLEAN, f"{NONE_PLEDGED}\n{NO_DEALINGS}")
    full = governance("Clean audit. The promoters have pledged no shares, and there were no large related-party dealings.")
    blank = governance("", None)
    assert add(full, registry, kinds) == full and add(blank, registry, kinds) == blank
    assert notes(full, registry, kinds) == []


def test_the_analyst_is_told_what_is_left_out_with_the_line():
    registry, kinds = pages(CLEAN, NONE_PLEDGED)
    (told,) = notes(governance(CLEAN), registry, kinds)
    assert "no pledging of shares" in told and "[s2]" in told


@pytest.mark.parametrize("question,reason,asked", [
    ("cash_backed", "Operations brought in Rs 410 crore of cash.", "profit"),
    ("cash_backed", "Profit was Rs 300 crore.", "cash"),
    ("cash_backed", "Operating cash of Rs 410 crore beat a profit of Rs 300 crore.", None),
    ("news_flow", "The board approved a new office.", "latest quarter"),
    ("news_flow", "Quarterly profit rose 40%.", None),
])
def test_both_halves_of_a_question_are_asked_for(question, reason, asked):
    registry, kinds = pages("Net cash generated from operating activities 410\nProfit for the year 300")
    kinds["s1"] = "annual_report"
    call = registry.add("https://a.example/call.pdf#page=1", "Call, Q2 FY27, page 1")
    registry.add_passage(call, "Profit after tax for the quarter grew 40%.")
    kinds[call] = "transcript"
    told = notes(Answer(question_id=question, score=1, reason=reason, source_ids=["s1"]), registry, kinds)
    assert (len(told) == 1 and asked in told[0]) if asked else told == []


def test_the_last_pass_over_a_report_adds_it():
    registry, kinds = pages(CLEAN, NONE_PLEDGED)
    (got,) = guards.finish([governance(CLEAN)], registry, "Alpha Limited", None, kinds, "2026-12-30")
    assert "no pledging of shares" in got.reason
