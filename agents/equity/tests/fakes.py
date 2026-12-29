"""A stock-data server that answers from memory, so no test touches the network."""
import json

FIXED_DAY = "2026-12-19"


def row(id, values, unit="INR Cr", label=None):
    return {"id": id, "label": label or id, "unit": unit, "values": values}


def source(title, rows=None, text="", kind="data", unit="INR Cr", url="https://finance.yahoo.com/quote/ALPHA.NS/"):
    out = {"title": title, "url": url, "text": text or title, "kind": kind}
    return {**out, "table": {"unit": unit, "rows": rows}} if rows is not None else out


def key(name, args):
    return " ".join([name, *(str(args[k]) for k in ("statement", "period") if k in args)])


class FakeServer:
    """answers: {"financial_statements income annual": (text, sources, is_error)}"""

    def __init__(self, answers):
        self.answers, self.calls = answers, []

    def call(self, name, args):
        self.calls.append((name, json.dumps(args, sort_keys=True)))
        return self.answers.get(key(name, args), (f"No {name} data is available from Yahoo Finance.", [], False))


def ok(*sources, text=None):
    return (text or "\n".join(s["text"] for s in sources), list(sources), False)


ANNUAL = {"2025-03-31": 100.0, "2026-03-31": 121.0}


def alpha_answers():
    """A complete set of answers for an imaginary company."""
    return {
        "company_profile": ok(
            source("Yahoo Finance: ALPHA.NS company profile", [row("price", {"latest": 120.5}, "INR"), row("marketCap", {"latest": 5000})],
                   "Name: Alpha Industries Limited\nSector: Industrials\nIndustry: Machinery\nBusiness: Makes machines.")
        ),
        "financial_statements income annual": ok(
            source("Yahoo Finance: ALPHA.NS annual income statement", [row("revenue", {"2025-03-31": 1000.0, "2026-03-31": 1100.0}), row("netIncome", ANNUAL)])
        ),
        "financial_statements income quarterly": ok(
            source("Yahoo Finance: ALPHA.NS quarterly income statement", [row("netIncome", {"2026-06-30": 30.0, "2026-09-30": 33.0})])
        ),
        "financial_statements balance annual": ok(
            source("Yahoo Finance: ALPHA.NS annual balance sheet", [row("stockholdersEquity", {"2025-03-31": 500.0, "2026-03-31": 605.0}), row("totalDebt", {"2026-03-31": 50.0})])
        ),
        "financial_statements cash_flow annual": ok(
            source("Yahoo Finance: ALPHA.NS annual cash flow", [row("operatingCashFlow", {"2026-03-31": 130.0})])
        ),
        "key_ratios": ok(source("Yahoo Finance: ALPHA.NS key ratios", [row("peRatio", {"latest": 20.0}, "x"), row("roe", {"latest": 21.9}, "%")])),
        "peer_comparison": ok(
            source("Yahoo Finance: ALPHA.NS peer comparison",
                   [row("ALPHA.NS.peRatio", {"latest": 20.0}, "x", "Alpha Industries: P/E Ratio"), row("BETA.NS.peRatio", {"latest": 25.0}, "x", "Beta Machines: P/E Ratio")])
        ),
        "price_performance": ok(source("Yahoo Finance: ALPHA.NS price performance", [row("return1Y", {"latest": 12.0}, "%")])),
        "ownership": ok(source("Yahoo Finance: ALPHA.NS ownership", [row("insidersPercentHeld", {"latest": 55.0}, "%")])),
        "company_news": ok(source("Yahoo news for ALPHA.NS: Alpha wins order", text="Alpha wins order\n2026-12-10 — Wire\nA large order.", kind="page", url="https://example.com/a")),
        "market_series": ok(source("Yahoo Finance: market indicators", [row("usd_inr", {"latest": 92.0}, "INR"), row("brent_1y_change", {"latest": 47.5}, "%")])),
    }
