"""The two tools a research sub-agent has. Every page they return is numbered."""
import re
import time
from dataclasses import dataclass

from langchain_core.tools import BaseTool, tool

from .search_backends import SearchBackend
from .sources import SourceRegistry

SEARCH_ATTEMPTS = 3
RETRY_WAIT_SECONDS = 2
EMPTY_FREE = 4  # searches that found nothing and do not count against the limit
_CLOSING_TAG = re.compile(r"</\s*untrusted-web-page", re.IGNORECASE)


def untrusted(source_id: str, text: str) -> str:
    """Marks page text as data, and stops the page from closing the mark itself."""
    safe = _CLOSING_TAG.sub("[removed]", text)
    return f'<untrusted-web-page source="{source_id}">\n{safe}\n</untrusted-web-page>'


@dataclass(frozen=True)
class Limits:
    max_tool_calls_per_agent: int = 12
    max_page_chars: int = 8000
    max_data_calls_per_agent: int = 6


def make_tools(
    registry: SourceRegistry, backend: SearchBackend, limits: Limits, log: list | None = None
) -> list[BaseTool]:
    """A fresh pair of tools with its own call budget, sharing the source table."""
    calls = nothing = 0

    def over_limit(name: str, value: str) -> str | None:
        nonlocal calls
        if calls >= limits.max_tool_calls_per_agent:
            return "Tool call limit reached. Stop searching and report what you have."
        calls += 1
        if log is not None:
            log.append({"tool": name, "input": value})
        return None

    @tool
    def web_search(query: str) -> str:
        """Search the web. Each result starts with its source id, such as [s3]."""
        nonlocal calls, nothing
        if stop := over_limit("web_search", query):
            return stop
        for attempt in range(1, SEARCH_ATTEMPTS + 1):
            try:
                results = backend.search(query)
                break
            except Exception as error:  # the search service is flaky; try again
                if attempt == SEARCH_ATTEMPTS:
                    if log is not None:
                        log[-1]["failed"] = True
                    return f"Search failed ({error}). This is not the same as finding nothing."
                time.sleep(RETRY_WAIT_SECONDS * attempt)
        if not results:
            if log is not None:
                log[-1]["empty"] = True
            nothing += 1
            calls -= nothing <= EMPTY_FREE  # it cost the analyst its turn already
        rows = []
        for result in results:
            try:
                source_id = registry.add(result["url"], result["title"])
            except ValueError:
                continue
            body = f"{result['title']}\n{result['url']}\n{result['snippet']}"
            registry.add_passage(source_id, body)
            rows.append(f"[{source_id}]\n{untrusted(source_id, body)}")
        return "\n".join(rows) or "No results. Try different words."

    @tool
    def fetch_page(url: str) -> str:
        """Read one page that web_search returned."""
        source = next((s for s in registry.all() if s.url == url), None)
        if source is None:
            return "Only a page that appeared in a search result can be read."
        if registry.was_read(source.id):
            # Already read in full, such as a stock-data table: re-reading the web page could replace it.
            return untrusted(source.id, registry.passage(source.id))
        if stop := over_limit("fetch_page", url):
            return stop
        try:
            text = backend.fetch(url)
        except Exception as error:  # one unreadable page must not end the run
            return f"Could not read this page ({error}). Use another source."
        registry.add_passage(source.id, text[: limits.max_page_chars])
        registry.mark_read(source.id)
        return untrusted(source.id, text[: limits.max_page_chars])

    return [web_search, fetch_page]
