"""The auditor's opinion is read by code: a paid run called a clean one "not clean" because of a remark on back-ups."""
import pytest
from sentiment_agent.sources import SourceRegistry

from picks_agent.audit import audit_opinion

CLEAN = (
    "In our opinion and to the best of our information and according to the explanations given to us, the aforesaid {basis}financial\n"
    "statements give the information required by the Companies Act, 2013 (“the Act”) in the manner so required and give a true and fair\n"
    "view in conformity with the Indian Accounting Standards prescribed under section 133 of the Act."
)
EXCEPT = CLEAN.replace("the aforesaid", "except for the {possible}effects of the matter described in the Basis for Qualified Opinion section, the aforesaid", 1)
DUTY = "The Board is responsible for the preparation of these consolidated financial statements that give a true and fair view and are free from material misstatement."


def pages(*texts, kind="annual_report"):
    registry, kinds = SourceRegistry(), {}
    for n, text in enumerate(texts, 1):
        page = registry.add(f"https://a.example/ar.pdf#page={n}", f"Annual Report, FY26, page {n}")
        registry.add_passage(page, text)
        kinds[page] = kind
    return registry, kinds


def test_a_clean_opinion_on_both_accounts_is_quoted_from_its_page():
    found = audit_opinion(*pages("Our year.", CLEAN.format(basis="standalone "), DUTY, CLEAN.format(basis="consolidated ")))
    assert found.clean is True
    assert "consolidated" in found.text.lower() and "[s4]" in found.text and "[s2]" in found.text
    assert "true and fair" in found.text and "[s3]" not in found.text, "the board's duty is not an opinion"
    assert found.text.index("[s4]") < found.text.index("[s2]"), "the whole group comes first"


def test_a_remark_on_record_keeping_does_not_make_the_opinion_unclean():
    remark = "(b) In our opinion, proper books of account have been kept by the Company, except for the matters stated in the paragraph 1(f) below on reporting under Rule 11(g)."
    found = audit_opinion(*pages(CLEAN.format(basis="consolidated "), remark))
    assert found.clean is True and "record-keeping" in found.text and "[s2]" in found.text


@pytest.mark.parametrize("text", [
    EXCEPT.format(basis="consolidated ", possible=""),
    EXCEPT.format(basis="consolidated ", possible="possible "),
    "Adverse Opinion\nIn our opinion, because of the matter described below, the aforesaid consolidated financial statements do not give a true and fair view in conformity with the Indian Accounting Standards.",
    "Disclaimer of Opinion\nWe do not express an opinion on the accompanying consolidated financial statements of the Company.",
    "Qualified Opinion\n" + CLEAN.format(basis="consolidated "),
])
def test_an_opinion_that_is_not_clean_is_never_called_clean(text):
    found = audit_opinion(*pages(text))
    assert found.clean is False and "not clean" in found.text and "[s1]" in found.text


def test_one_bad_opinion_is_enough():
    found = audit_opinion(*pages(CLEAN.format(basis="standalone "), EXCEPT.format(basis="consolidated ", possible="")))
    assert found.clean is False


def test_doubt_about_survival_and_emphasis_are_passed_on():
    found = audit_opinion(*pages(CLEAN.format(basis="consolidated "), "Material Uncertainty Related to Going Concern\nWe draw attention to Note 4, the Group has incurred losses."))
    assert found.clean is True and "going concern" in found.text.lower() and "[s2]" in found.text


def test_other_peoples_words_settle_nothing():
    for text in (DUTY, "The auditors have expressed an unmodified opinion.", "Key policies: g) Modified opinion(s) in the draft audit report."):
        assert audit_opinion(*pages(text)) is None
    assert audit_opinion(*pages(CLEAN.format(basis="consolidated "), kind="transcript")) is None


def test_the_opinion_names_its_pages_for_a_report_to_cite():
    registry, kinds = pages(CLEAN.format(basis="consolidated "), CLEAN.format(basis=""))
    assert audit_opinion(registry, kinds).pages == ["s1", "s2"]
