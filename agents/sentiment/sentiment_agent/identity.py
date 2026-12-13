"""Who the company is, checked before any question is asked, and which packs that brings."""
from typing import Literal

from langchain.agents import create_agent
from langchain.agents.middleware import ModelCallLimitMiddleware
from langchain.agents.structured_output import ToolStrategy
from pydantic import field_validator

from .budget import ReportWhenSpent
from .contract import CompanyProfile, Facts, ResearchInput, RevenueSource, Sourced, Wire, parse_json_text
from .prompts import IDENTITY
from .search_backends import SearchBackend
from .sources import SourceRegistry
from .tools import Limits, make_tools

LARGE_FROM = 1e12  # Rs 1,00,000 crore
MID_FROM = 3.3e11  # Rs 33,000 crore
LENDER_INDUSTRIES = ("Banks", "Credit Services", "Mortgage Finance")


class Flag(Wire):
    value: bool | None
    source_ids: list[str]


class IdentityFindings(Wire):
    """What the identity check found."""

    matches_company: bool
    business_summary: Sourced
    revenue_sources: list[RevenueSource]
    is_lender: Flag
    is_insurer: Flag
    government_owned: Flag
    export_heavy: Flag
    cyclical: Flag
    recently_listed: Flag

    _from_text = field_validator(
        "business_summary", "revenue_sources", "is_lender", "is_insurer", "government_owned",
        "export_heavy", "cyclical", "recently_listed", mode="before",
    )(parse_json_text)


def size_of(market_cap: float | None) -> Literal["large", "mid", "small"] | None:
    if not market_cap:
        return None
    if market_cap >= LARGE_FROM:
        return "large"
    return "mid" if market_cap >= MID_FROM else "small"


def build_profile(
    input: ResearchInput,
    facts: Facts,
    model,
    backend: SearchBackend,
    limits: Limits,
    log: list | None = None,
    callbacks: list | None = None,
) -> CompanyProfile:
    if not facts.price:
        raise RuntimeError(f"There is no current price for {input.symbol}.")
    log = [] if log is None else log
    registry = SourceRegistry(prefix="p")
    agent = create_agent(
        model,
        make_tools(registry, backend, limits, log),
        system_prompt=IDENTITY.format(
            company=input.company_name,
            symbol=input.symbol,
            exchange=input.exchange,
            today=input.today,
            sector=facts.sector or "unknown",
            industry=facts.industry or "unknown",
        ),
        middleware=[
            ReportWhenSpent(log, limits.max_tool_calls_per_agent, "IdentityFindings"),
            ModelCallLimitMiddleware(run_limit=limits.max_tool_calls_per_agent + 12, exit_behavior="error"),
        ],
        response_format=ToolStrategy(IdentityFindings),
    )
    state = agent.invoke(
        {"messages": [{"role": "user", "content": f"Identify {input.company_name} ({input.exchange}: {input.symbol})."}]},
        {"callbacks": callbacks or [], "recursion_limit": 120},
    )
    searches = [c for c in log if c["tool"] == "web_search"]
    if searches and all(c.get("failed") for c in searches):
        raise RuntimeError("The identity check could not search the web, so nothing was saved.")
    if not registry.all():
        raise RuntimeError("The web search returned no search results, so nothing can be verified.")
    found: IdentityFindings = state["structured_response"]

    def known(ids: list[str]) -> list[str]:
        return [i for i in ids if registry.has(i)]

    def settled(flag: Flag) -> bool | None:
        return flag.value if known(flag.source_ids) else None

    if not found.matches_company:
        raise RuntimeError(f"The pages found describe a different company than {input.company_name}.")
    summary = Sourced(text=found.business_summary.text.strip(), source_ids=known(found.business_summary.source_ids))
    if not summary.text or not summary.source_ids:
        raise RuntimeError("No source supports a description of the business, so nothing was saved.")

    revenue = [
        r.model_copy(update={"source_ids": known(r.source_ids)})
        for r in found.revenue_sources
        if known(r.source_ids)
    ]
    industry = facts.industry
    is_lender = any(name in industry for name in LENDER_INDUSTRIES) if industry else settled(found.is_lender)
    is_insurer = industry.startswith("Insurance") if industry else settled(found.is_insurer)

    flags = [found.is_lender, found.is_insurer, found.government_owned, found.export_heavy, found.cyclical, found.recently_listed]
    cited = {
        i
        for ids in [summary.source_ids, *(r.source_ids for r in revenue), *(known(f.source_ids) for f in flags)]
        for i in ids
    }
    return CompanyProfile(
        symbol=input.symbol,
        name=input.company_name,
        exchange=input.exchange,
        sector=facts.sector,
        industry=industry,
        market_cap=facts.market_cap,
        size=size_of(facts.market_cap),
        business_summary=summary,
        revenue_sources=revenue,
        is_lender=is_lender,
        is_insurer=is_insurer,
        government_owned=settled(found.government_owned),
        export_heavy=settled(found.export_heavy),
        cyclical=settled(found.cyclical),
        recently_listed=settled(found.recently_listed),
        sources=[s for s in registry.all() if s.id in cited],
    )


def select_packs(profile: CompanyProfile) -> list[str]:
    packs = []
    if profile.is_lender:
        packs.append("lender")
    if profile.industry == "Information Technology Services":
        packs.append("it_services")
    if profile.industry and profile.industry.startswith("Drug Manufacturers"):
        packs.append("pharma")
    if profile.government_owned:
        packs.append("government")
    return packs
