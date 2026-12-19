"""The score out of 100. Fixed rules over the collected figures, so the same figures always give the same score.

Every cutoff here is a rule of thumb, not a proven predictor. Change them here and nowhere else.
"""
import json
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from statistics import median

from .ingestion.manifest import Manifest
from .ingestion.periods import parse_period
from .schemas.findings import Citation, MacroDriver
from .schemas.score import Category, Rating, ResearchScore, ScoreWarning, Signal

WEIGHTS = {
    "valuation": 25, "fundamentals": 20, "growth": 15, "resilience": 10, "management": 10,
    "shareholding": 5, "products": 5, "economy": 5, "analysts": 5,
}
LABELS = {
    "valuation": "Undervalued", "fundamentals": "Fundamentals and EPS", "growth": "Future growth", "resilience": "Resilience",
    "management": "Management", "shareholding": "Shareholding", "products": "Products and services", "economy": "Economy",
    "analysts": "Analyst ratings",
}
CLOSER_LOOK, MIXED = 65, 45
MIN_COVERAGE = 60
WEAK = 40  # below this, a low price has a reason
CHEAP_FOR_A_REASON = 50
COST_OF_EQUITY = 13  # percent a year an investor in Indian shares might ask for
MAX_GROWTH = 30  # percent; nobody should pay for faster growth than this lasting
MIN_SIMILAR = 3
FREAK = 150  # percent; a quarter's profit does not really grow like this, so the year-earlier quarter was not a normal one
ONE_OFF = 0.25  # net profit this far from normalised profit holds something that will not repeat

Scale = Sequence[tuple[float, float]]
# Each scale maps a figure to points out of 100, in straight lines between the pairs.
AGAINST_OTHERS: Scale = ((0.5, 100), (1, 50), (1.5, 0))
AGAINST_GROWTH: Scale = ((0.5, 100), (1, 70), (2, 30), (3, 0))
CASH_YIELD: Scale = ((0, 0), (3, 50), (7, 100))
ROE: Scale = ((0, 0), (10, 35), (15, 60), (20, 80), (25, 100))
PROFIT_GROWTH: Scale = ((-10, 0), (0, 20), (10, 55), (20, 85), (30, 100))
SALES_GROWTH: Scale = ((-5, 0), (0, 15), (10, 50), (20, 80), (30, 100))
QUARTER_PROFIT: Scale = ((-20, 0), (0, 35), (15, 65), (30, 90), (40, 100))
MARGIN_CHANGE: Scale = ((-3, 0), (0, 55), (3, 100))
CASH_BACKING: Scale = ((0, 0), (0.5, 25), (1, 75), (1.3, 100))
DEBT: Scale = ((0, 100), (0.5, 80), (1, 55), (2, 20), (3, 0))
INTEREST_COVER: Scale = ((1, 0), (2, 25), (4, 60), (8, 90), (12, 100))
BAD_LOANS: Scale = ((0, 100), (1, 85), (2, 65), (4, 35), (7, 0))
BAD_LOANS_CHANGE: Scale = ((0.8, 100), (1, 75), (1.25, 40), (1.6, 0))
CAPITAL: Scale = ((12, 10), (15, 35), (18, 60), (22, 85), (27, 100))
SOLVENCY: Scale = ((1.5, 10), (1.8, 50), (2.2, 90), (2.5, 100))
PROMOTER: Scale = ((5, 20), (30, 50), (50, 80), (65, 95), (75, 100))
INSTITUTIONS: Scale = ((0, 0), (10, 40), (25, 70), (45, 100))
FOREIGN: Scale = ((0, 30), (10, 60), (20, 85), (30, 100))
FOREIGN_CHANGE: Scale = ((-3, 0), (0, 50), (2, 85), (4, 100))
ANALYST_RATING: Scale = ((1, 100), (2, 80), (2.5, 60), (3, 45), (4, 15), (5, 0))
TARGET: Scale = ((-20, 0), (0, 35), (15, 65), (30, 90), (45, 100))

BAD_LOANS_JUMP, EARLY_BAD_LOANS_JUMP = 1.5, 3
CAPS = {"net_worth": 35, "losses": 45, "bad_loans": 60, "early_bad_loans": 60}

_BAD = re.compile(r"gross\s+(?:npas?|non[\s-]*performing)|\bgnpas?\b|stage\s*(?:iii|3)\b", re.I)
_NOT_BAD = re.compile(r"\bnet\b|provision|\becl\b|coverage|writ(?:e|ten)|stage\s*(?:ii|2|i|1)\b", re.I)
_EARLY = re.compile(r"stage\s*(?:ii|2)\b", re.I)
_NOT_EARLY = re.compile(r"%|provision|\becl\b|coverage|ratio|stage\s*(?:iii|3)\b", re.I)
_CAPITAL = re.compile(r"capital\s+adequacy|\bcrar\b|capital\s+to\s+risk", re.I)
_SOLVENCY = re.compile(r"solvency\s+(?:ratio|margin)", re.I)
_TIER = re.compile(r"\btier\b", re.I)
_FOREIGN = re.compile(r"foreign\s+(?:portfolio|institutional)|\bfpis?\b|\bfiis?\b", re.I)
_FOREIGN_LINE = re.compile(
    r"^(?:foreign\s+(?:portfolio|institutional)\s+investors?|fpis?|fiis?)[^\d\n]*(?:[\d,]{6,}\s+)?(\d{1,2}(?:\.\d+)?)\s*%?$", re.I | re.M
)


def points(value: float, scale: Scale) -> int:
    if value <= scale[0][0]:
        return round(scale[0][1])
    for (x1, y1), (x2, y2) in zip(scale, scale[1:]):
        if value <= x2:
            return round(y1 + (y2 - y1) * (value - x1) / (x2 - x1))
    return round(scale[-1][1])


@dataclass(frozen=True)
class Figure:
    value: float
    period: str
    citation: Citation


def _when(period: str) -> str:
    return str(parse_period(period) or period)


def _yearly(first: float, last: float, years: int) -> float:
    return ((last / first) ** (1 / years) - 1) * 100


def _name(driver: MacroDriver) -> frozenset[str]:
    return frozenset(w.removesuffix("s") for w in re.findall(r"[a-z0-9]+", driver.name.lower()))


def outside_drivers(macro: Sequence[MacroDriver], industry: Sequence[MacroDriver]) -> list[MacroDriver]:
    """Both analysts' drivers, counting once a force that both name or that both read from the same place."""

    def same(a: MacroDriver, b: MacroDriver) -> bool:
        places = [{(c.file_path, c.section_id) for c in d.citations} for d in (a, b)]
        return _name(a) == _name(b) or (a.direction == b.direction and bool(places[0] & places[1]))

    return [*macro, *(d for d in industry if not any(same(d, m) for m in macro))]


class Scorer:
    def __init__(
        self, manifest: Manifest, docs_root: Path, company_type: str, peers: Sequence[str],
        drivers: Sequence[MacroDriver], ratings: Mapping[str, Rating],
    ) -> None:
        self.manifest, self.root = manifest, Path(docs_root)
        self.company_type, self.peers, self.drivers, self.ratings = company_type, peers, drivers, ratings
        self.lends = company_type in ("lender", "insurer")  # their balance sheet is the business, so debt and cash flow say little
        paths = {s.file_path for d in manifest.docs for s in d.sections if s.file_path.endswith(".json")}
        self.tables = {p: self._load(p) for p in sorted(paths)}
        self.found: dict[str, list[Signal]] = {}
        self.missing: dict[str, list[str]] = {}
        self.warnings: list[ScoreWarning] = []

    # ---- reading ----

    def _load(self, path: str) -> dict[str, dict[str, float]]:
        rows = json.loads((self.root / path.removeprefix("/docs/")).read_text(encoding="utf8"))["rows"]
        return {r["id"]: {k: v for k, v in r["values"].items() if v is not None} for r in rows}

    def _series(self, path: str, *ids: str) -> list[Figure]:
        """A row's figures, oldest first: the first of `ids` that has any."""
        file_path = f"/docs/{path}.json"
        for row in ids:
            if values := self.tables.get(file_path, {}).get(row):
                return [Figure(v, k, Citation(file_path=file_path, section_id=row, excerpt=f"{k}: {v}")) for k, v in sorted(values.items())]
        return []

    def _one(self, path: str, *ids: str) -> Figure | None:
        series = self._series(path, *ids)
        return series[-1] if series else None

    def _workbook(self, table: str, row: str) -> dict[str, Figure]:
        """A row of the user's own workbook, by period."""
        for path in self.tables:
            if path.startswith("/docs/history/") and path.endswith(f"/{table}.json"):
                if series := self._series(path.removeprefix("/docs/").removesuffix(".json"), row):
                    return {f.period: f for f in series}
        return {}

    @staticmethod
    def _year_before(series: list[Figure]) -> Figure | None:
        last = parse_period(series[-1].period) if series else None
        for f in series[:-1]:
            p = parse_period(f.period)
            if last and p and (p.year, p.month, p.span) == (last.year - 1, last.month, last.span):
                return f
        return None

    def _pages(self):
        """The company's own pages about itself, presentations first."""
        for kind in ("presentation", "annual_report"):
            for doc in (d for d in self.manifest.docs if d.kind == kind):
                for s in (s for s in doc.sections if not s.entity):
                    yield doc, s, (self.root / s.file_path.removeprefix("/docs/")).read_text(encoding="utf8").split("\n\n", 1)[-1]

    def _from_documents(self, what: re.Pattern, unlike: re.Pattern | None = None, percent: bool = False) -> list[Figure]:
        """A row in the documents whose columns have named periods, oldest first. Of several, the one that runs latest."""
        latest, best = (0, 0), []
        for _, s, text in self._pages():
            for line in text.splitlines():
                label, *cells = line.split(" | ")
                if not cells or not what.search(label) or (unlike and unlike.search(label)):
                    continue
                if percent and not re.search(r"%|ratio|percent", line, re.I):
                    continue
                dated: dict[tuple[int, int], Figure] = {}
                for cell in cells:
                    name, _, number = cell.rpartition(": ")
                    period = parse_period(name)
                    if period and re.fullmatch(r"[\d,]+(?:\.\d+)?\s*%?", number.strip()):
                        cite = Citation(file_path=s.file_path, section_id=s.section_id, excerpt=f"{name}: {number}".strip())
                        # A quarter and a half year can end on the same day; one of them is enough.
                        dated.setdefault((period.year, period.month), Figure(float(number.strip().rstrip("% ").replace(",", "")), str(period), cite))
                if dated and max(dated) > latest:
                    latest, best = max(dated), [dated[k] for k in sorted(dated)]
        return best

    def _foreign_line(self) -> Figure | None:
        """A shareholding table without named columns: how much foreign investors hold, at one date."""
        for doc, s, text in self._pages():
            if re.search(r"shareholding", text, re.I) and (match := _FOREIGN_LINE.search(text)):
                return Figure(float(match[1]), doc.period, Citation(file_path=s.file_path, section_id=s.section_id, excerpt=match[0]))
        return None

    # ---- writing down ----

    def _add(self, category: str, label: str, value: str, compared: str, score: int, *used: Figure | None) -> None:
        cites = [f.citation for f in used if f]
        self.found.setdefault(category, []).append(Signal(label=label, value=value, compared_with=compared, points=score, citations=cites))

    def _lacks(self, category: str, what: str) -> None:
        self.missing.setdefault(category, []).append(what)

    def _warn(self, kind: str, text: str, *used: Figure) -> None:
        self.warnings.append(ScoreWarning(text=text, cap=CAPS[kind], citations=[f.citation for f in used]))

    def _rated(self, category: str, topic: str, label: str, lacking: str) -> None:
        if rating := self.ratings.get(topic):
            self.found.setdefault(category, []).append(Signal(
                label=label, value=f"{rating.rating} out of 5", compared_with=rating.reason, points=(rating.rating - 1) * 25, by="ai", citations=rating.citations,
            ))
        else:
            self._lacks(category, lacking)

    # ---- categories ----

    def _profits(self) -> list[Figure]:
        return self._series("statements/annual_income", "normalizedIncome", "netIncome", "netIncomeCommonStockholders")

    def _price_to_earnings(self) -> tuple[float, list[Figure]] | None:
        """Yahoo's figure, unless last year's profit holds a one-off: then the market value over normalised profit."""
        yahoo, cap = self._one("ratios/key_ratios", "peRatio"), self._one("ratios/company_profile", "marketCap")
        net, normal = self._one("statements/annual_income", "netIncome"), self._one("statements/annual_income", "normalizedIncome")
        if net and normal and cap and normal.value > 0 and abs(net.value - normal.value) > ONE_OFF * normal.value:
            return cap.value / normal.value, [cap, normal]
        return (yahoo.value, [yahoo]) if yahoo and yahoo.value > 0 else None

    def _similar_multiples(self) -> list[Figure]:
        path = "/docs/peers/peer_comparison.json"
        others = {
            row.split(".")[0]: Figure(v["latest"], "latest", Citation(file_path=path, section_id=row, excerpt=f"latest: {v['latest']}"))
            for row, v in self.tables.get(path, {}).items()
            if row.endswith(".peRatio") and row.split(".")[0] != self.manifest.symbol and v.get("latest", 0) > 0
        }
        chosen = [others[p] for p in self.peers if p in others]
        return chosen if len(chosen) >= MIN_SIMILAR else list(others.values())

    def _past_multiples(self) -> list[tuple[float, Figure]]:
        price, profit = self._workbook("prices", "price"), self._workbook("annual_income", "net_profit")
        shares = self._workbook("balance_sheet", "no_of_equity_shares")
        together = sorted(price.keys() & profit.keys() & shares.keys())[-5:]
        return [(price[p].value * shares[p].value / (profit[p].value * 1e7), price[p]) for p in together if profit[p].value > 0 and shares[p].value > 0]

    def _valuation(self) -> None:
        profits, pe = self._profits(), self._price_to_earnings()
        if profits and profits[-1].value <= 0:
            self._add("valuation", "Price to earnings", "no profit", "a loss last year, so no earnings support the price", 0, profits[-1])
        elif pe:
            self._against_earnings(*pe, profits)
        else:
            self._lacks("valuation", "price to earnings")
        if self.lends:
            book, roe = self._one("ratios/key_ratios", "priceToBook"), self._one("ratios/key_ratios", "roe")
            if book and roe and roe.value > 0 and book.value > 0:
                fair = roe.value / COST_OF_EQUITY
                self._add("valuation", "Price to book against what it earns", f"{book.value:.2f}", f"about {fair:.2f} fits a return on equity of {roe.value:.1f}%", points(book.value / fair, AGAINST_OTHERS), book, roe)
            else:
                self._lacks("valuation", "price to book")
            return
        cap, cash = self._one("ratios/company_profile", "marketCap"), self._one("statements/annual_cash_flow", "freeCashFlow")
        if cap and cash and cap.value > 0:
            share = cash.value / cap.value * 100
            self._add("valuation", "Free cash flow against market value", f"{share:.1f}%", f"cash left after investing, {_when(cash.period)}; 7% or more is cheap", points(share, CASH_YIELD), cash, cap)
        else:
            self._lacks("valuation", "free cash flow")

    def _against_earnings(self, pe: float, used: list[Figure], profits: list[Figure]) -> None:
        similar = self._similar_multiples()
        if len(similar) >= MIN_SIMILAR:
            middle = median(f.value for f in similar)
            self._add("valuation", "Price to earnings against similar companies", f"{pe:.1f}", f"{middle:.1f} is typical of {len(similar)} similar companies", points(pe / middle, AGAINST_OTHERS), *used, *similar)
        else:
            self._lacks("valuation", "similar companies to compare the price with")
        past = self._past_multiples()
        if len(past) >= 3:
            usual = median(v for v, _ in past)
            self._add("valuation", "Price to earnings against its own past", f"{pe:.1f}", f"{usual:.1f} was usual over {len(past)} years", points(pe / usual, AGAINST_OTHERS), *used, *(f for _, f in past))
        else:
            self._lacks("valuation", "the company's own past valuations")
        if len(profits) >= 3 and profits[0].value > 0:
            rate = _yearly(profits[0].value, profits[-1].value, len(profits) - 1)
            if rate > 0:
                ratio = pe / min(rate, MAX_GROWTH)
                self._add("valuation", "Price against profit growth", f"{ratio:.1f}", f"profit grew {rate:.1f}% a year; 1 or less is cheap for the growth", points(ratio, AGAINST_GROWTH), *used, profits[0], profits[-1])
            else:
                self._add("valuation", "Price against profit growth", "no growth", f"profit shrank {-rate:.1f}% a year", 10, *used, profits[0], profits[-1])

    def _per_share(self) -> tuple[str, list[Figure]]:
        if len(eps := self._series("statements/annual_income", "dilutedEps", "basicEps")) >= 3:
            return "EPS growth", eps
        profit, shares = self._workbook("annual_income", "net_profit"), self._workbook("balance_sheet", "no_of_equity_shares")
        both = sorted(p for p in profit.keys() & shares.keys() if shares[p].value > 0)[-4:]
        if len(both) >= 3:
            return "EPS growth", [Figure(profit[p].value * 1e7 / shares[p].value, p, profit[p].citation) for p in both]
        return "Profit growth (EPS not given)", self._profits()

    def _fundamentals(self) -> None:
        if roe := self._one("ratios/key_ratios", "roe"):
            self._add("fundamentals", "Return on equity", f"{roe.value:.1f}%", "15% or more is good", points(roe.value, ROE), roe)
        else:
            self._lacks("fundamentals", "return on equity")

        label, eps = self._per_share()
        if eps and eps[-1].value <= 0:
            self._add("fundamentals", label, "a loss", _when(eps[-1].period), 0, eps[-1])
        elif len(eps) >= 3 and eps[0].value > 0:
            rate = _yearly(eps[0].value, eps[-1].value, len(eps) - 1)
            self._add("fundamentals", label, f"{rate:+.1f}% a year", f"over {len(eps) - 1} years to {_when(eps[-1].period)}", points(rate, PROFIT_GROWTH), eps[0], eps[-1])
        else:
            self._lacks("fundamentals", "EPS over several years")

        profit = {f.period: f for f in self._series("statements/quarterly_income", "normalizedIncome", "netIncome")}
        sales = self._series("statements/quarterly_income", "revenue", "operatingRevenue")
        before = self._year_before(sales)
        if before and {before.period, sales[-1].period} <= profit.keys() and before.value > 0 and sales[-1].value > 0:
            now, then = (profit[f.period].value / f.value * 100 for f in (sales[-1], before))
            self._add("fundamentals", "Profit margin, latest quarter", f"{now:.1f}%", f"{then:.1f}% a year earlier", points(now - then, MARGIN_CHANGE) if now > 0 else 0, sales[-1], before, profit[sales[-1].period], profit[before.period])
        else:
            self._lacks("fundamentals", "the latest quarter's margin against a year earlier")

        if not self.lends:
            cash = {f.period: f for f in self._series("statements/annual_cash_flow", "operatingCashFlow")}
            both = [f for f in self._series("statements/annual_income", "netIncome") if f.period in cash][-3:]
            earned = sum(f.value for f in both)
            if earned > 0:
                ratio = sum(cash[f.period].value for f in both) / earned
                self._add("fundamentals", "Profit backed by cash", f"{ratio:.2f} times", f"cash from the business against profit, last {len(both)} years", points(ratio, CASH_BACKING), *both, *(cash[f.period] for f in both))

    def _future(self) -> None:
        sales = self._series("statements/annual_income", "revenue", "operatingRevenue")
        if len(sales) >= 3 and sales[0].value > 0 and sales[-1].value > 0:
            rate = _yearly(sales[0].value, sales[-1].value, len(sales) - 1)
            self._add("growth", "Sales growth", f"{rate:+.1f}% a year", f"over {len(sales) - 1} years to {_when(sales[-1].period)}", points(rate, SALES_GROWTH), sales[0], sales[-1])
        else:
            self._lacks("growth", "sales over several years")
        for label, rows, ratio, scale in (
            ("Sales, latest quarter", ("revenue", "operatingRevenue"), "revenueGrowth", SALES_GROWTH),
            ("Profit, latest quarter", ("normalizedIncome", "netIncome"), "earningsGrowth", QUARTER_PROFIT),
        ):
            series = self._series("statements/quarterly_income", *rows)
            before = self._year_before(series)
            rate = (series[-1].value / before.value - 1) * 100 if before and before.value > 0 else None
            given = self._one("ratios/key_ratios", ratio)
            if rate is not None and rate <= FREAK:
                self._add("growth", label, f"{rate:+.1f}%", f"{_when(series[-1].period)} against a year earlier", points(rate, scale), series[-1], before)
            elif rate is None and given and given.value <= FREAK:
                self._add("growth", label, f"{given.value:+.1f}%", "against a year earlier, as Yahoo gives it", points(given.value, scale), given)
            else:
                self._lacks("growth", f"{label[0].lower()}{label[1:]}, against a year earlier")
        self._rated("growth", "outlook", "Order book and expansion plans", "order book and expansion plans")

    def _resilience(self) -> None:
        profits = self._profits()
        if len(profits) >= 3:
            steps = list(zip(profits, profits[1:]))
            rose = sum(b.value > max(a.value, 0) for a, b in steps)
            self._add("resilience", "Profit held up", f"rose in {rose} of {len(steps)} years", f"to {_when(profits[-1].period)}", round(100 * rose / len(steps)), *profits)
        else:
            self._lacks("resilience", "profits over several years")
        if self.company_type == "lender":
            self._loans()
        elif self.company_type == "insurer":
            self._solvency()
        else:
            self._debt()

    def _debt(self) -> None:
        equity = self._one("statements/annual_balance", "stockholdersEquity", "commonStockEquity")
        debt = self._one("ratios/key_ratios", "debtToEquity")
        if debt and not (equity and equity.value <= 0):
            self._add("resilience", "Debt to equity", f"{debt.value:.2f} times", "under 1 is comfortable for most businesses", points(debt.value, DEBT), debt)
        else:
            self._lacks("resilience", "debt to equity")
        earned = self._one("statements/annual_income", "ebit", "operatingIncome")
        interest = self._one("statements/annual_income", "interestExpense")
        if earned and interest and interest.value > 0 and earned.period == interest.period:
            cover = earned.value / interest.value
            self._add("resilience", "Profit against interest to pay", f"{cover:.1f} times", "4 or more is comfortable", points(cover, INTEREST_COVER), earned, interest)

    def _loans(self) -> None:
        if bad := self._from_documents(_BAD, _NOT_BAD, percent=True):
            now, before = bad[-1], self._year_before(bad)
            self._add("resilience", "Bad loans", f"{now.value:g}%", self._dated(now, before), points(now.value, BAD_LOANS), now, before)
            if before and before.value > 0:
                times = now.value / before.value
                self._add("resilience", "Change in bad loans", f"{times:.2f} times", "the share a year earlier", points(times, BAD_LOANS_CHANGE), now, before)
                if times >= BAD_LOANS_JUMP and now.value >= 1:
                    self._warn("bad_loans", f"Bad loans rose to {now.value:g}% of loans at {now.period}, from {before.value:g}% a year earlier.", now, before)
        else:
            self._lacks("resilience", "bad loans (gross NPA or Stage III)")
        early = self._from_documents(_EARLY, _NOT_EARLY)
        if len(early) >= 2 and early[-2].value > 0 and early[-1].value / early[-2].value >= EARLY_BAD_LOANS_JUMP:
            now, before = early[-1], early[-2]
            unit = self.manifest.find(now.citation.file_path, now.citation.section_id)[1].unit
            amount = f"{unit} {now.value:,.0f}" if unit else f"{now.value:,.0f}"
            self._warn("early_bad_loans", f"Loans showing early signs of trouble (Stage II) jumped to {amount} at {now.period}, from {before.value:,.0f} at {before.period}. Not all of these go bad.", now, before)
        if capital := self._from_documents(_CAPITAL, _TIER, percent=True):
            now, before = capital[-1], self._year_before(capital)
            self._add("resilience", "Capital to absorb losses", f"{now.value:g}%", self._dated(now, before), points(now.value, CAPITAL), now, before)
        else:
            self._lacks("resilience", "capital adequacy")

    @staticmethod
    def _dated(now: Figure, before: Figure | None) -> str:
        return f"at {now.period}; {before.value:g}% a year earlier" if before else f"at {now.period}"

    def _solvency(self) -> None:
        if found := self._from_documents(_SOLVENCY):
            now = found[-1]
            value = now.value / 100 if now.value > 20 else now.value  # written as 210% or as 2.10
            self._add("resilience", "Solvency ratio", f"{value:g}", f"at {now.period}; the regulator asks for 1.5", points(value, SOLVENCY), now)
        else:
            self._lacks("resilience", "solvency ratio")

    def _shareholding(self) -> None:
        inside, institutions = self._one("ownership/ownership", "insidersPercentHeld"), self._one("ownership/ownership", "institutionsPercentHeld")
        if inside and inside.value >= 5:  # some companies, such as large banks, have no promoter at all
            self._add("shareholding", "Promoter and insider holding", f"{inside.value:.1f}%", "over half shows commitment", points(inside.value, PROMOTER), inside)
        if institutions:
            self._add("shareholding", "Held by institutions", f"{institutions.value:.1f}%", "funds and other large investors", points(institutions.value, INSTITUTIONS), institutions)
        if not inside and not institutions:
            self._lacks("shareholding", "who owns the shares")
        foreign = self._from_documents(_FOREIGN, percent=True)
        if len(foreign) >= 2:
            now, before = foreign[-1], foreign[-2]
            self._add("shareholding", "Foreign investors (FIIs)", f"{now.value:g}%", f"{before.value:g}% at {before.period}", points(now.value - before.value, FOREIGN_CHANGE), now, before)
            return
        if held := self._foreign_line():
            self._add("shareholding", "Foreign investors (FIIs)", f"{held.value:g}%", f"{held.period}; no earlier figure to compare", points(held.value, FOREIGN), held)
        self._lacks("shareholding", "whether foreign investors are buying or selling")

    def _economy(self) -> None:
        if not self.drivers:
            self._lacks("economy", "verified outside conditions")
            return
        ways = [d.direction for d in self.drivers]
        helped, hurt = ways.count("tailwind"), ways.count("headwind")
        self.found["economy"] = [Signal(
            label="Outside conditions", value=f"{helped} helping, {hurt} hurting", compared_with="; ".join(f"{d.name}: {d.direction}" for d in self.drivers),
            points=round(50 + 50 * (helped - hurt) / max(len(ways), 2)),  # one driver alone is thin evidence, so it moves the score less
            citations=[c for d in self.drivers for c in d.citations],
        )]

    def _analysts(self) -> None:
        rating, count = self._one("ratios/key_ratios", "recommendationMean"), self._one("ratios/key_ratios", "analystCount")
        if rating and count and count.value >= 3:
            self._add("analysts", "Average rating", f"{rating.value:.1f}", f"1 is strong buy, 5 is sell; {count.value:.0f} analysts", points(rating.value, ANALYST_RATING), rating, count)
        else:
            self._lacks("analysts", "the average analyst rating")
        target, price = self._one("ratios/key_ratios", "targetMeanPrice"), self._one("ratios/company_profile", "price")
        if target and price and price.value > 0:
            gap = (target.value / price.value - 1) * 100
            self._add("analysts", "Average target against today's price", f"{gap:+.0f}%", "analysts' targets are often too hopeful", points(gap, TARGET), target, price)
        else:
            self._lacks("analysts", "analysts' price targets")

    def _money_warnings(self) -> None:
        equity = self._one("statements/annual_balance", "stockholdersEquity", "commonStockEquity")
        if equity and equity.value < 0:
            self._warn("net_worth", f"The company owes more than it owns: net worth was negative at {_when(equity.period)}.", equity)
        last = self._profits()[-3:]
        if len(last) == 3 and all(f.value < 0 for f in last):
            self._warn("losses", f"The company made a loss in each of the last three years, to {_when(last[-1].period)}.", *last)

    # ---- the total ----

    def score(self, verified: bool) -> ResearchScore:
        """`verified` is False when some findings failed their checks."""
        self.found, self.missing, self.warnings = {}, {}, []
        self._valuation()
        self._fundamentals()
        self._future()
        self._resilience()
        self._rated("management", "management", "Track record and openness", "evidence of whether management keeps its promises")
        self._shareholding()
        self._rated("products", "products", "Usefulness and demand", "evidence on the products and services")
        self._economy()
        self._analysts()
        self._money_warnings()

        # A lender without its bad loans, or an insurer without its solvency, has not had its safety checked.
        essential = {"lender": "Bad loans", "insurer": "Solvency ratio"}.get(self.company_type)
        unchecked = essential and all(s.label != essential for s in self.found.get("resilience", []))

        categories = []
        for name, weight in WEIGHTS.items():
            signals = self.found.get(name, [])
            # Plans alone do not make a growth score.
            enough = signals if name in ("management", "products") else [s for s in signals if s.by == "rule"]
            mean = round(sum(s.points for s in signals) / len(signals)) if enough and not (name == "resilience" and unchecked) else None
            categories.append(Category(id=name, label=LABELS[name], weight=weight, score=mean, signals=signals, missing=self.missing.get(name, [])))
        by_id = {c.id: c for c in categories}
        valuation, fundamentals, resilience = by_id["valuation"], by_id["fundamentals"], by_id["resilience"]

        notes = []
        weak = [c.label for c in (fundamentals, resilience) if c.score is not None and c.score < WEAK]
        if weak and valuation.score is not None and valuation.score > CHEAP_FOR_A_REASON:
            notes.append(f"Cheap for a reason: the price looks low, but these scored badly: {', '.join(weak)}. So Undervalued counts as {CHEAP_FOR_A_REASON}, not {valuation.score}.")
            valuation.score = CHEAP_FOR_A_REASON

        scored = [c for c in categories if c.score is not None]
        coverage = sum(c.weight for c in scored)
        overall = None
        if coverage >= MIN_COVERAGE and valuation.score is not None and fundamentals.score is not None:
            overall = round(sum(c.score * c.weight for c in scored) / coverage)
            cap = min((w.cap for w in self.warnings), default=100)
            if overall > cap:
                notes.append(f"Held at {cap} because of a serious warning. Without it the score would be {overall}.")
                overall = cap
        if overall is None:
            band = "not_enough_data"
        else:
            band = "closer_look" if overall >= CLOSER_LOOK else "mixed" if overall >= MIXED else "be_careful"
        evidence = "thin" if coverage < 70 else "strong" if verified and coverage >= 90 else "partial"
        return ResearchScore(overall=overall, band=band, evidence=evidence, coverage=coverage, categories=categories, warnings=self.warnings, notes=notes)
