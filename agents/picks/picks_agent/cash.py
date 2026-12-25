"""Whether profit became cash. It is arithmetic, so code answers: a paid test gave a good mark to cash "far below profit"."""
from sentiment_agent.contract import Answer
from sentiment_agent.sources import SourceRegistry

LEAST_YEARS = 2


def cash_answer(years: list[dict], name: str, ticker: str, financial: bool, registry: SourceRegistry) -> Answer | None:
    """`years`: oldest first, each with `year`, and `cash` from operations and `profit` in Rs crore. None when there is too little to go by."""
    known = [y for y in years if y["cash"] is not None and y["profit"] is not None]
    cash, profit = sum(round(y["cash"]) for y in known), sum(round(y["profit"]) for y in known)
    if len(known) < LEAST_YEARS or profit <= 0:
        return None
    first, last = known[0], known[-1]
    share = cash / profit
    page = registry.add(f"https://finance.yahoo.com/quote/{ticker}/cash-flow/", f"{name}: cash flow and profit by year, Yahoo Finance")
    rows = "\n".join(f"{y['year']}: cash from operations Rs {round(y['cash']):,} crore, net profit Rs {round(y['profit']):,} crore" for y in known)
    span = f"{first['year']} to {last['year']}"
    registry.add_passage(page, f"{name}, consolidated, amounts in Rs crore\n{rows}\n{span}: cash from operations Rs {cash:,} crore, net profit Rs {profit:,} crore, or {share:.0%} of profit")
    registry.mark_read(page)
    if financial:
        return Answer(question_id="cash_backed", score=0, source_ids=[page], reason=(
            "This check says little about a bank or lender: the loans it gives out count as cash spent, so its cash flow turns negative when it grows. "
            f"Its net profit in {last['year']} was Rs {round(last['profit']):,} crore."
        ))
    good_each_year = all(y["cash"] >= 0.8 * y["profit"] for y in known)
    if share < 0:
        score, verdict = -2, "The business used up cash while it reported profits."
    elif share < 0.5:
        score, verdict = -1, "Less than half of the profit arrived as cash."
    elif share < 0.8:
        score, verdict = 0, "A good part of the profit has not arrived as cash."
    elif share >= 1 and good_each_year:
        score, verdict = 2, "Profit has been fully backed by cash."
    else:
        score, verdict = 1, "Over these years the profit arrived as cash, though not in every single year." if share >= 1 else "Most of the profit arrived as cash."
    return Answer(question_id="cash_backed", score=score, source_ids=[page], reason=(
        f"{verdict} From {span} the group's operations brought in Rs {cash:,} crore of cash against Rs {profit:,} crore of net profit, or {share:.0%}. "
        f"In {last['year']} it was Rs {round(last['cash']):,} crore against Rs {round(last['profit']):,} crore."
    ))
