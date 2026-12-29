import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from sentiment_agent.data_tools import DataServerUnavailable, StockDataServer, make_data_tools
from sentiment_agent.sources import SourceRegistry
from sentiment_agent.tools import Limits

FAKE = Path(__file__).with_name("fake_stock_server.py")


def start() -> StockDataServer:
    return StockDataServer(sys.executable, [str(FAKE)])


def tools_by_name(server, registry, limits=Limits(), log=None):
    return {t.name: t for t in make_data_tools(server, registry, limits, log)}


def test_lists_tools_and_calls_one():
    with start() as server:
        assert {"key_ratios", "boom"} <= {t["name"] for t in server.tools}
        text, sources, is_error = server.call("key_ratios", {"symbol": "TCS"})
    assert not is_error
    assert text == "Ratios for TCS"
    assert sources[0]["kind"] == "data"


def test_data_tool_numbers_sources_marks_data_read_and_wraps_text():
    registry, log = SourceRegistry(), []
    with start() as server:
        out = tools_by_name(server, registry, log=log)["key_ratios"].invoke({"symbol": "TCS"})
    assert "[s1]" in out and "[s2]" in out
    assert "<untrusted-web-page" in out
    assert registry.was_read("s1") and not registry.was_read("s2")
    assert registry.passage("s1") == "P/E 20"
    assert registry.url("s2") == "https://news.example.com/TCS"
    assert log == [{"tool": "key_ratios", "input": '{"symbol": "TCS"}'}]


def test_data_budget_is_separate_and_enforced():
    registry = SourceRegistry()
    with start() as server:
        tool = tools_by_name(server, registry, Limits(max_data_calls_per_agent=1))["key_ratios"]
        tool.invoke({"symbol": "TCS"})
        before = len(registry.all())
        second = tool.invoke({"symbol": "INFY"})
    assert "limit reached" in second.lower()
    assert len(registry.all()) == before


def test_a_failing_tool_is_reported_not_raised():
    registry, log = SourceRegistry(), []
    with start() as server:
        out = tools_by_name(server, registry, log=log)["boom"].invoke({"symbol": "TCS"})
    assert "failed" in out.lower()
    assert registry.all() == []
    assert log[-1]["failed"] is True


def test_a_server_that_cannot_start_raises_unavailable():
    with pytest.raises(DataServerUnavailable):
        StockDataServer("definitely-not-a-command-xyz", [], start_timeout=5).__enter__()


def test_parallel_calls_from_threads_get_distinct_source_ids():
    registry = SourceRegistry()
    symbols = [f"C{i}" for i in range(8)]
    with start() as server:
        tool = tools_by_name(server, registry, Limits(max_data_calls_per_agent=20))["key_ratios"]
        with ThreadPoolExecutor(8) as pool:
            outs = list(pool.map(lambda s: tool.invoke({"symbol": s}), symbols, timeout=30))
    data_ids = {s.id for s in registry.all() if "yahoo" in s.url}
    assert len(data_ids) == 8
    assert all("[s" in out for out in outs)
