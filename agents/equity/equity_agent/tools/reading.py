"""What agents use to read a run's documents. Every answer says exactly what to cite."""
import json
from pathlib import Path
from typing import Literal

from langchain_core.tools import BaseTool, tool
from sentiment_agent.tools import untrusted

from ..ingestion.manifest import Manifest, ManifestDoc
from .access import ALL_FOLDERS, folder_of
from .search import candidates, search, window

_TABLES = {
    "income": "/docs/statements/{period}_income.json",
    "balance": "/docs/statements/{period}_balance.json",
    "cash_flow": "/docs/statements/{period}_cash_flow.json",
    "ratios": "/docs/ratios/key_ratios.json",
    "price": "/docs/ratios/price_performance.json",
    "peers": "/docs/peers/peer_comparison.json",
    "ownership": "/docs/ownership/ownership.json",
}
PROFILE, MACRO = "/docs/ratios/company_profile.json", "/docs/macro/market_series.json"
# What to look for on each side of an industry, in words any industry's documents use.
INDUSTRY_PAGES = {
    "Overview": "industry overview outlook structure developments", "Demand": "market size demand growth",
    "Regulation": "regulation regulatory policy guidelines", "Competition": "competition competitors market share",
}
PAGES_PER_TOPIC = 2
GAP = "List it in gaps; do not estimate it."


def peer_symbols(manifest: Manifest) -> list[str]:
    """Every company in the peer table except this one."""
    ids = [s.section_id for d in manifest.docs if d.kind == "peers" for s in d.sections]
    own = {manifest.symbol, f"{manifest.symbol}.NS", f"{manifest.symbol}.BO"}
    return [p for p in dict.fromkeys(i.rsplit(".", 1)[0] for i in ids) if p not in own]


def make_reading_tools(docs_root: Path, manifest: Manifest, folders: tuple[str, ...]) -> dict[str, BaseTool]:
    """Every reading tool, limited to the given folders. Each agent is handed only the ones it needs."""

    pools: dict[tuple[str, ...], list] = {}

    def pool(where: tuple[str, ...]) -> list:
        """Read once per agent: a long annual report is hundreds of files."""
        if where not in pools:
            pools[where] = candidates(manifest, docs_root, where)
        return pools[where]

    def readable(doc: ManifestDoc) -> bool:
        return folder_of(doc.sections[0].file_path) in folders

    def table(path: str, rows: list[str] | None, what: str) -> str:
        doc = next((d for d in manifest.docs if d.sections and d.sections[0].file_path == path and readable(d)), None)
        if doc is None:
            return f"The {what} table is not available. {GAP}"
        body = json.loads((Path(docs_root) / path.removeprefix("/docs/")).read_text(encoding="utf8"))
        wanted = [r for r in body["rows"] if not rows or r["id"] in rows]
        unknown = sorted(set(rows or []) - {r["id"] for r in body["rows"]})
        lines = [f"{body['title']}", f"file_path: {path}", f"accounts: {body['basis'] or 'not stated'}"]
        if body["note"]:
            lines.append(f"note: {body['note']}")
        lines.append("section_id | line | unit | values")
        for r in wanted:
            values = "; ".join(f"{k}: {'not available' if v is None else v}" for k, v in r["values"].items())
            lines.append(f"{r['id']} | {r['label']} | {r['unit']} | {values}")
        if unknown:
            lines.append(f"No such rows: {', '.join(unknown)}. Rows here: {', '.join(r['id'] for r in body['rows'])}")
        return untrusted(path, "\n".join(lines))

    def results(query: str, sections: list) -> str:
        found = search(query, sections)
        if not found:
            return f"Nothing matched '{query}'. Try other words, such as the full name of an abbreviation. If it is not there: {GAP}"
        return shown(query, found)

    def shown(query: str, found: list) -> str:
        out = []
        for doc, section, text in found:
            about = [
                f"{doc.title}, {doc.period}: {section.title}",
                f"file_path: {section.file_path}",
                f"section_id: {section.section_id}",
                f"page: {section.page}; unit: {section.unit or 'not stated on this page'}; accounts: {section.basis or 'not stated'}",
            ]
            if section.entity:
                about.append(f"about another company: {section.entity}")
            out.append(untrusted(section.file_path, "\n".join([*about, "", window(text, query)])))
        return "\n".join(out)

    @tool
    def get_manifest_summary() -> str:
        """What documents and tables there are for this company, their periods, and what is missing."""
        mine = [d for d in manifest.docs if readable(d)]
        return untrusted("/docs/manifest.json", manifest.model_copy(update={"docs": mine}).summary())

    @tool
    def get_company_profile() -> str:
        """The company's name, sector, industry, business, share price and market value."""
        doc = next((d for d in manifest.docs if d.kind == "profile"), None)
        if doc is None:
            return f"{manifest.company_name} ({manifest.exchange}: {manifest.symbol}). No profile is available; use the manifest."
        body = json.loads((Path(docs_root) / PROFILE.removeprefix("/docs/")).read_text(encoding="utf8"))
        figures = "\n".join(f"{r['label']}: {r['values']['latest']} {r['unit']}" for r in body["rows"])
        return untrusted(PROFILE, f"{manifest.symbol} on {manifest.exchange}\n{body['text']}\n{figures}")

    @tool
    def get_sector_peers() -> str:
        """Similar listed companies, by the symbols a research plan may name as peers."""
        peers = peer_symbols(manifest)
        if not peers:
            return "No peers are available. Leave peers empty."
        rows = {s.section_id: s.title for d in manifest.docs if d.kind == "peers" for s in d.sections}
        names = {p: next(t for i, t in rows.items() if i.startswith(f"{p}.")).split(": ")[0] for p in peers}
        return untrusted("peers", "\n".join(f"{symbol}: {name}" for symbol, name in names.items()))

    @tool
    def read_financial_table(
        statement: Literal["income", "balance", "cash_flow", "ratios", "price", "peers", "ownership"],
        period: Literal["annual", "quarterly", "latest"] = "annual",
        rows: list[str] | None = None,
    ) -> str:
        """Exact Yahoo Finance figures. `period` matters for income, balance and cash_flow only. `rows` limits the answer to those ids."""
        period = "quarterly" if period == "quarterly" else "annual"
        return table(_TABLES[statement].format(period=period), rows, f"{period} {statement.replace('_', ' ')}")

    @tool
    def read_peer_comparison() -> str:
        """Yahoo Finance's figures for this company and similar listed ones, side by side."""
        return table(_TABLES["peers"].format(period="annual"), None, "peer comparison")

    @tool
    def read_company_history(table_name: str, rows: list[str] | None = None) -> str:
        """Longer history from the user's own workbook, such as table_name 'annual_income' or 'balance_sheet'."""
        paths = [d.sections[0].file_path for d in manifest.docs if d.kind == "history" and readable(d)]
        if not paths:
            return "No workbook was supplied. Use read_financial_table."
        wanted = [p for p in paths if table_name in (p, p.rsplit("/", 1)[1].removesuffix(".json"))]
        if not wanted:
            return f"No table '{table_name}'. Tables: {', '.join(p.rsplit('/', 1)[1].removesuffix('.json') for p in paths)}"
        return "\n".join(table(p, rows, table_name) for p in wanted)

    @tool
    def fetch_macro_indicators() -> str:
        """The rupee, crude oil, indices, the US bond yield and commodities: latest, and change over 3 months and 1 year."""
        return table(MACRO, None, "market indicators")

    @tool
    def search_filing_sections(query: str, kind: str | None = None) -> str:
        """The best matching pages of the company's documents, by keyword. `kind` limits it to one folder, such as
        'presentations', 'annual_reports', 'management', 'news' or 'other'."""
        texts = tuple(f for f in folders if f in {folder_of(s.file_path) for d in manifest.docs for s in d.sections if s.file_path.endswith(".md")})
        if kind and kind not in texts:
            reason = "holds nothing for this company" if kind in folders else "is not a folder you can search" if kind not in ALL_FOLDERS else "is one you cannot read"
            return f"'{kind}' {reason}. Folders you can search: {', '.join(texts) or 'none'}."
        return results(query, pool((kind,) if kind else texts))

    @tool
    def read_industry_pages(business: str) -> str:
        """The pages that say most about the industry: overview, demand, regulation and competition, in one call.
        `business` is what the industry sells in its own words, two or three of them, such as 'cement' or 'two wheelers'."""
        sections, taken, out = pool(folders), set(), []
        for topic, words in INDUSTRY_PAGES.items():
            query = f"{business} {words}"
            fresh = search(query, [c for c in sections if id(c) not in taken])[:PAGES_PER_TOPIC]
            taken |= {id(hit) for hit in fresh}
            out += [f"## {topic}", shown(query, fresh) if fresh else f"Nothing found. {GAP}"]
        return "\n".join(out)

    @tool
    def search_transcript_sections(query: str, quarter: str | None = None) -> str:
        """The best matching parts of the earnings-call transcripts, by keyword. `quarter` is like 'Q2 FY27'."""
        quarters = [d.period for d in manifest.docs if d.kind == "transcript"]
        if not quarters:
            return (
                "No earnings-call transcript was supplied. Do not report Q&A pushback or a change of tone. For what management "
                "says, use search_filing_sections with kind 'management' or 'presentations'."
            )
        if quarter and quarter not in quarters:
            return f"No transcript for {quarter}. Transcripts: {', '.join(quarters)}."
        return results(query, [c for c in pool(("transcripts",)) if quarter in (None, c[0].period)])

    made = [
        get_manifest_summary, get_company_profile, get_sector_peers, read_financial_table, read_peer_comparison, read_company_history,
        fetch_macro_indicators, search_filing_sections, read_industry_pages, search_transcript_sections,
    ]
    return {t.name: t for t in made}
