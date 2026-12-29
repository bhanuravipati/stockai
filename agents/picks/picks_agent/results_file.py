"""A company's results as it files them with the exchange: tagged data (XBRL), where each figure carries its period and whose accounts it is.

Read by code, so a quarter is never taken for a year, nor the parent alone for the group. One file holds one quarter of one set of
accounts, so a growth needs the file of the same quarter a year earlier too. Amounts are filed in full rupees.
Why: docs/superpowers/research/2026-12-29-document-search.md."""
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from datetime import date

from equity_agent.ingestion import local_docs

CRORE = 1e7
# Names as filed, by layout: most companies, then banks, then insurers. The prefix differs between filings, so only the last part counts.
MEASURES = {
    "Revenue from operations": ("RevenueFromOperations",),
    "Interest earned": ("InterestEarned",),
    "Net premium income": ("NetPremiumIncome",),
    "Premium earned": ("PremiumEarned",),
    "Other income": ("OtherIncome",),
    "Total income": ("Income",),
    "Profit before tax": ("ProfitBeforeTax", "ProfitLossFromOrdinaryActivitiesBeforeTax"),
    "Tax": ("TaxExpense",),
    "Net profit": ("ProfitLossForPeriod", "ProfitLossForThePeriod", "ProfitLossAfterTaxAndExtraordinaryItems", "ProfitLossAfterTax"),
}
_MEASURE_OF = {tag: name for name, tags in MEASURES.items() for tag in tags}
_CAN_BE_A_LOSS = ("Profit before tax", "Net profit")
WHOSE = {"consolidated": "the whole group", "standalone": "the parent company alone"}
_SO_FAR = {2: "the first half of", 3: "the first nine months of", 4: "the full year"}

Period = tuple[date, date]


class NotResults(ValueError):
    """Said to the person who added the file."""


@dataclass(frozen=True)
class Results:
    company: str
    symbol: str
    basis: str
    quarter: Period
    figures: dict[Period, dict[str, float]]  # in crore

    @property
    def period(self) -> str:
        return _label(self.quarter)


def _label(period: Period) -> str:
    return local_docs._quarter_of(period[1].month, period[1].year)


def _quarters_long(period: Period) -> int:
    return round((period[1] - period[0]).days / 91.3)


def _year_before(period: Period) -> Period:
    return tuple(d.replace(year=d.year - 1, day=28 if (d.month, d.day) == (2, 29) else d.day) for d in period)


def read(data: bytes) -> Results:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise NotResults("it is not the XBRL (.xml) file of the results") from error
    if "<!DOCTYPE" in text or "<!ENTITY" in text:  # a filing has neither, and they can make a parser read other files
        raise NotResults("it holds parts a results file never has")
    try:
        root = ET.fromstring(text.encode("utf-8") if "encoding=" not in text[:100] else data)
    except (ET.ParseError, LookupError, ValueError) as error:
        raise NotResults("it is not the XBRL (.xml) file of the results") from error
    last = lambda tag: tag.rpartition("}")[2] if isinstance(tag, str) else ""  # noqa: E731

    periods: dict[str, Period] = {}
    for context in root:
        if last(context.tag) != "context":
            continue
        parts = {last(e.tag): (e.text or "").strip() for e in context.iter()}
        if "explicitMember" in parts or "typedMember" in parts:
            continue  # one segment's figure, or one reason's, not the company's
        try:
            periods[context.get("id", "")] = date.fromisoformat(parts["startDate"][:10]), date.fromisoformat(parts["endDate"][:10])
        except (KeyError, ValueError):
            continue  # a balance on one day

    told, seen = {}, {}
    for fact in root:
        name, value = last(fact.tag), (fact.text or "").strip()
        if name in ("NameOfTheCompany", "NSESymbol", "Symbol", "NatureOfReportStandaloneConsolidated") and value:
            told.setdefault(name, value)
        elif (measure := _MEASURE_OF.get(name)) and fact.get("contextRef") in periods and value:
            try:
                seen.setdefault(periods[fact.get("contextRef")], {}).setdefault(measure, set()).add(float(value) / CRORE)
            except ValueError:
                continue
    # Two figures for one thing: which is right cannot be told.
    figures = {p: {m: next(iter(v)) for m, v in given.items() if len(v) == 1} for p, given in seen.items()}
    nature = told.get("NatureOfReportStandaloneConsolidated", "").lower()
    basis = next((b for b in WHOSE if b in nature), None)
    quarters = [p for p, given in figures.items() if given and _quarters_long(p) == 1]
    if not quarters:
        raise NotResults("it has no quarter's sales or profit in it")
    if not basis:
        raise NotResults("it does not say whether it is consolidated or standalone")
    return Results(told.get("NameOfTheCompany", ""), (told.get("NSESymbol") or told.get("Symbol") or "").upper(), basis, max(quarters, key=lambda p: p[1]), figures)


def _money(crore: float) -> str:
    return f"{'-' if crore < 0 else ''}₹{abs(crore):,.2f} crore"


def _change(measure: str, now: float, then: float) -> str:
    if measure in _CAN_BE_A_LOSS and (now < 0 or then < 0):
        return "a loss in both" if now < 0 and then < 0 else "a loss now, against a profit" if now < 0 else "against a loss a year earlier"
    if then <= 0:
        return "too small then to give a growth"
    growth = (now / then - 1) * 100
    return f"{'up' if growth >= 0 else 'down'} {abs(growth):,.1f}%"


def page(results: Results, others: list[Results]) -> str:
    """What an agent reads: a table in the shape basis.py checks answers against, and the same in sentences that can be quoted."""
    quarter, before = results.quarter, _year_before(results.quarter)
    now = results.figures[quarter]
    then = next((r.figures[before] for r in [results, *others] if r.basis == results.basis and r.figures.get(before)), {})
    label, ago = _label(quarter), _label(before)
    order = [m for m in MEASURES if m in now]
    both = [m for m in order if m in then]
    day = lambda d: f"{d.day} {d:%b %Y}"  # noqa: E731
    text = [
        f"{results.company or 'The company'}: {results.basis} results for {label}, the quarter from {day(quarter[0])} to {day(quarter[1])}, as filed with the stock exchange.",
        f"These figures are of {WHOSE[results.basis]}.",
    ]
    for m in order:
        line = f"{m} was {_money(now[m])} in {label}"
        text.append(line + (f", against {_money(then[m])} in {ago}, a year earlier: {_change(m, now[m], then[m])}." if m in then else "."))
    if both:
        text += ["", results.basis.capitalize(), "₹ crore", label, ago, "YoY"]
        for m in both:
            change = f"{(now[m] / then[m] - 1) * 100:+.1f}%" if now[m] >= 0 and then[m] > 0 else "n/a"
            text += [m, f"{now[m]:,.2f}", f"{then[m]:,.2f}", change]
    for period, given in results.figures.items():
        if period[1] == quarter[1] and (long := _quarters_long(period)) in _SO_FAR and given:
            told = ", ".join(f"{m[0].lower()}{m[1:]} {_money(given[m])}" for m in MEASURES if m in given)
            text += ["", f"For {_SO_FAR[long]} {label[3:]} ({day(period[0])} to {day(period[1])}), not one quarter: {told}."]
    return "\n".join(text)
