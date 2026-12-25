import pytest

from picks_agent.contract import RunInput


def company(symbol="ABC", industry="Widgets"):
    return {
        "symbol": symbol, "exchange": "NSE", "name": f"{symbol} Ltd", "sector": "Industrials",
        "industry": industry, "evidence": [], "headlines": [],
    }


def run_data(symbols=("ABC",), run_id="run1", previous=None):
    return {
        "runId": run_id, "today": "2026-12-22", "previousRunId": previous, "instructions": "",
        "questions": [{"id": "business.moat", "domain": "business", "text": "Is there a moat?"}],
        "companies": [company(s) for s in symbols],
    }


@pytest.fixture
def make_run():
    return lambda *args, **kwargs: RunInput.model_validate(run_data(*args, **kwargs))
