import pytest
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult

from sentiment_agent.contract import Facts, ResearchInput
from sentiment_agent.identity import build_profile, select_packs, size_of
from sentiment_agent.tools import Limits

INPUT = ResearchInput(company_name="HDFC Bank", symbol="HDFCBANK", exchange="NSE", today="2026-12-13")
BANK = Facts(sector="Financial Services", industry="Banks - Regional", market_cap=1.2e13, price=1700.0)


class FakeBackend:
    def search(self, query):
        return [{"title": "About", "url": "https://a.example/about", "snippet": "a bank"}]

    def fetch(self, url):
        return "page"


def flag(value=None, ids=()):
    return {"value": value, "sourceIds": list(ids)}


def findings(**over):
    base = {
        "matchesCompany": True,
        "businessSummary": {"text": "A private bank.", "sourceIds": ["p1"]},
        "revenueSources": [
            {"name": "Lending", "detail": "interest", "sourceIds": ["p1"]},
            {"name": "Rumour", "detail": "x", "sourceIds": ["p9"]},
        ],
        "isLender": flag(), "isInsurer": flag(), "governmentOwned": flag(False, ["p1"]),
        "exportHeavy": flag(), "cyclical": flag(True, ["p1"]), "recentlyListed": flag(True, ["p9"]),
    }
    return {**base, **over}


class Identity(BaseChatModel):
    report: dict
    seen: list = []

    @property
    def _llm_type(self):
        return "identity"

    def bind_tools(self, tools, **kwargs):
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):
        self.seen.append(messages)
        spent = "searches are used up" in messages[-1].text
        if not spent and not any(isinstance(m, ToolMessage) for m in messages):
            reply = AIMessage(content="", tool_calls=[{"name": "web_search", "args": {"query": "about"}, "id": "q1"}])
        else:
            reply = AIMessage(content="", tool_calls=[{"name": "IdentityFindings", "args": self.report, "id": "f1"}])
        return ChatResult(generations=[ChatGeneration(message=reply)])


def profile(facts=BANK, **over):
    return build_profile(INPUT, facts, Identity(report=findings(**over), seen=[]), FakeBackend(), Limits())


def test_size_boundaries():
    assert size_of(1e12) == "large"
    assert size_of(3.3e11) == "mid"
    assert size_of(3.3e11 - 1) == "small"
    assert size_of(None) is None


def test_bank_industry_makes_a_lender_without_the_model():
    result = profile(isLender=flag(False, ["p1"]))
    assert result.is_lender is True and result.is_insurer is False
    assert select_packs(result) == ["lender"]
    assert result.size == "large"


def test_missing_industry_and_unsourced_flag_stays_unknown():
    result = profile(Facts(price=10.0), isLender=flag(True), governmentOwned=flag(True, ["p9"]))
    assert result.is_lender is None and result.government_owned is None
    assert select_packs(result) == []


def test_unsourced_entries_are_dropped_and_sources_are_prefixed():
    result = profile()
    assert [r.name for r in result.revenue_sources] == ["Lending"]
    assert result.cyclical is True and result.recently_listed is None
    assert [s.id for s in result.sources] == ["p1"]


def test_wrong_company_stops_the_run():
    with pytest.raises(RuntimeError, match="different company"):
        profile(matchesCompany=False)


def test_unsourced_summary_stops_the_run():
    with pytest.raises(RuntimeError, match="business"):
        profile(businessSummary={"text": "A bank.", "sourceIds": ["p9"]})


def test_no_price_stops_before_any_model_call():
    model = Identity(report=findings(), seen=[])
    with pytest.raises(RuntimeError, match="price"):
        build_profile(INPUT, Facts(industry="Banks"), model, FakeBackend(), Limits())
    assert model.seen == []


def test_government_pack_is_added_on_top_of_lender():
    assert select_packs(profile(governmentOwned=flag(True, ["p1"]))) == ["lender", "government"]


def test_industry_picks_the_it_and_pharma_packs():
    assert select_packs(profile(Facts(industry="Information Technology Services", price=1.0))) == ["it_services"]
    assert select_packs(profile(Facts(industry="Drug Manufacturers - Specialty & Generic", price=1.0))) == ["pharma"]


def test_a_thorough_check_does_not_hit_a_step_limit():
    class Thorough(Identity):
        def _generate(self, messages, stop=None, run_manager=None, **kwargs):
            done = sum(isinstance(m, ToolMessage) for m in messages)
            if 0 < done < 12:
                call = {"name": "web_search", "args": {"query": "more"}, "id": f"q{done}"}
                return ChatResult(generations=[ChatGeneration(message=AIMessage(content="", tool_calls=[call]))])
            return super()._generate(messages, stop, run_manager, **kwargs)

    log = []
    build_profile(INPUT, BANK, Thorough(report=findings(), seen=[]), FakeBackend(), Limits(), log=log)
    assert len(log) == 12

