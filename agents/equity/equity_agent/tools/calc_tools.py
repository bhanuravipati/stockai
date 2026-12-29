"""All arithmetic happens here. Each result carries the formula that made it, and the ledger remembers every one."""
import json
import math
import re
import threading
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from langchain_core.tools import BaseTool, StructuredTool

Result = dict[str, Any]


def _n(x: float) -> str:
    return f"{x:.12g}"


def _result(value: float, unit: str, formula: str) -> Result:
    if not math.isfinite(value):
        raise ValueError("the result is not a finite number")
    return {"value": value, "unit": unit, "formula": formula}


class FinancialCalculator:
    """Deterministic financial arithmetic. Every function raises ValueError when the answer would be meaningless."""

    @staticmethod
    def cagr(start_value: float, end_value: float, periods: float) -> Result:
        """Compound annual growth rate in percent. `periods` is the number of years between the two values."""
        if start_value <= 0 or periods <= 0:
            raise ValueError("start_value and periods must be positive")
        if end_value < 0:
            raise ValueError("end_value must not be negative; growth into a loss has no CAGR, so use compute_yoy_change")
        value = ((end_value / start_value) ** (1 / periods) - 1) * 100
        return _result(round(value, 2), "%", f"(({_n(end_value)}/{_n(start_value)})^(1/{_n(periods)}) - 1) * 100")

    @staticmethod
    def ratio(numerator: float, denominator: float, as_percentage: bool = True) -> Result:
        """One figure over another: a margin or return in percent, or a multiple such as P/B with as_percentage=False.

        Both figures must be in the same unit and from the same accounts (standalone or consolidated)."""
        if denominator == 0:
            raise ValueError("denominator cannot be zero")
        raw = numerator / denominator
        if as_percentage:
            return _result(round(raw * 100, 2), "%", f"{_n(numerator)}/{_n(denominator)} * 100")
        return _result(round(raw, 4), "x", f"{_n(numerator)}/{_n(denominator)}")

    @staticmethod
    def yoy_change(current: float, previous: float) -> Result:
        """Percent change from a previous period. Works when either figure is a loss: a positive result is an improvement."""
        if previous == 0:
            raise ValueError("previous is zero, so a percent change has no meaning")
        value = (current - previous) / abs(previous) * 100
        return _result(round(value, 2), "%", f"({_n(current)} - {_n(previous)}) / |{_n(previous)}| * 100")

    @staticmethod
    def average(values: list[float]) -> Result:
        """The mean of several figures, such as opening and closing equity."""
        if not values:
            raise ValueError("values is empty")
        listed = " + ".join(_n(v) for v in values)
        return _result(round(sum(values) / len(values), 4), "same as the inputs", f"({listed}) / {len(values)}")

    @staticmethod
    def difference(a: float, b: float) -> Result:
        """a minus b. For two percentages the answer is in percentage points."""
        return _result(round(a - b, 4), "same as the inputs", f"{_n(a)} - {_n(b)}")

    @staticmethod
    def to_crore(millions: float) -> Result:
        """Converts ₹ millions (Mn) to ₹ crore: 10 million is 1 crore."""
        return _result(round(millions / 10, 4), "INR Cr", f"{_n(millions)} / 10")

    @staticmethod
    def dcf_value(free_cash_flow: float, growth_pct: float, discount_pct: float, terminal_growth_pct: float, years: int) -> Result:
        """Present value of growing cash flows plus a terminal value. An estimate: state every assumption beside it."""
        if discount_pct <= terminal_growth_pct:
            raise ValueError("discount_pct must be above terminal_growth_pct")
        if not 1 <= years <= 30:
            raise ValueError("years must be between 1 and 30")
        growth, discount, terminal = 1 + growth_pct / 100, 1 + discount_pct / 100, terminal_growth_pct / 100
        total, cash = 0.0, free_cash_flow
        for year in range(1, years + 1):
            cash *= growth
            total += cash / discount**year
        total += cash * (1 + terminal) / (discount - 1 - terminal) / discount**years
        formula = (
            f"sum of {_n(free_cash_flow)}*(1+{_n(growth_pct)}%)^t/(1+{_n(discount_pct)}%)^t for t=1..{years}"
            f" + terminal value at {_n(terminal_growth_pct)}% growth"
        )
        return _result(round(total, 2), "same as the cash flow (an assumption-based estimate)", formula)


# The inputs that must come from a source. Periods and assumptions do not.
SOURCED: dict[str, tuple[str, ...]] = {
    "cagr": ("start_value", "end_value"),
    "ratio": ("numerator", "denominator"),
    "yoy_change": ("current", "previous"),
    "average": ("values",),
    "difference": ("a", "b"),
    "to_crore": ("millions",),
    "dcf_value": ("free_cash_flow",),
}


@dataclass(frozen=True)
class CalcEntry:
    op: str
    inputs: list[float]
    result: float
    unit: str
    formula: str
    arguments: dict[str, Any] = field(default_factory=dict)

    def recompute(self) -> float:
        return getattr(FinancialCalculator, self.op)(**self.arguments)["value"]


def _key(formula: str) -> str:
    return re.sub(r"\s+", "", formula).replace("×", "*")


class CalcLedger:
    """Every successful calculation of a run. Specialists work on parallel threads, so access is locked."""

    def __init__(self) -> None:
        self._entries: list[CalcEntry] = []
        self._lock = threading.Lock()

    def add(self, entry: CalcEntry) -> None:
        with self._lock:
            self._entries.append(entry)

    @property
    def entries(self) -> list[CalcEntry]:
        with self._lock:
            return list(self._entries)

    def find(self, formula: str) -> CalcEntry | None:
        return next((e for e in self.entries if _key(e.formula) == _key(formula)), None)


def calc_tools(ledger: CalcLedger) -> list[BaseTool]:
    def make(op: str) -> BaseTool:
        function: Callable[..., Result] = getattr(FinancialCalculator, op)

        def run(**arguments: Any) -> str:
            try:
                result = function(**arguments)
            except (ValueError, OverflowError, ZeroDivisionError) as error:  # raising would end the whole run
                return f"Error: {error}"
            inputs = [v for name in SOURCED[op] for v in (arguments[name] if op == "average" else [arguments[name]])]
            ledger.add(CalcEntry(op, inputs, result["value"], result["unit"], result["formula"], arguments))
            return json.dumps(result, ensure_ascii=False)

        # The schema comes from the function; `run` adds the ledger and turns errors into text.
        schema = StructuredTool.from_function(function, name=f"compute_{op}").args_schema
        return StructuredTool.from_function(run, name=f"compute_{op}", description=function.__doc__, args_schema=schema)

    return [make(op) for op in SOURCED]
