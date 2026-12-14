"""The stock-data MCP server's tools, as tools a research specialist can call.

The server (scripts/stock-data-mcp.ts) runs once per research run. The agent is synchronous and its specialists run
on parallel threads, so the MCP session lives on its own event loop thread and calls are handed to it. Every source a
tool returns goes into the run's source table, so answers can cite it and the reviewer can check them against it.
"""
import asyncio
import concurrent.futures
import json
import sys
import threading
from typing import Any, TextIO

from langchain_core.tools import BaseTool, StructuredTool
from mcp.client.session import ClientSession
from mcp.client.stdio import StdioServerParameters, stdio_client

from .budget import DATA_LIMIT_TEXT
from .sources import SourceRegistry
from .tools import Limits, untrusted

STOP_SECONDS = 10


class DataServerUnavailable(RuntimeError):
    """The stock-data server could not be started; the run goes on without it."""


class StockDataServer:
    def __init__(
        self,
        command: str,
        args: list[str],
        cwd: str | None = None,
        env: dict[str, str] | None = None,
        start_timeout: float = 30,
        call_timeout: float = 60,
        errlog: TextIO = sys.stderr,
    ) -> None:
        self._params = StdioServerParameters(command=command, args=args, cwd=cwd, env=env)
        self.start_timeout, self.call_timeout, self._errlog = start_timeout, call_timeout, errlog
        self.tools: list[dict[str, Any]] = []
        self._loop: asyncio.AbstractEventLoop | None = None
        self._thread: threading.Thread | None = None
        self._session: ClientSession | None = None
        self._stop: asyncio.Event | None = None
        self._main: concurrent.futures.Future | None = None

    async def _run(self, ready: concurrent.futures.Future) -> None:
        # One task opens and closes the connection: its task groups must exit where they were entered.
        try:
            self._stop = asyncio.Event()
            async with stdio_client(self._params, errlog=self._errlog) as (read, write):
                async with ClientSession(read, write) as session:
                    await session.initialize()
                    listed = await session.list_tools()
                    self._session = session
                    ready.set_result(
                        [{"name": t.name, "description": t.description or "", "input_schema": t.input_schema} for t in listed.tools]
                    )
                    await self._stop.wait()
        except BaseException as error:  # noqa: BLE001 — reported through `ready` when starting
            if not ready.done():
                ready.set_exception(error)
            elif not isinstance(error, (asyncio.CancelledError, GeneratorExit)):
                raise

    def __enter__(self) -> "StockDataServer":
        self._loop = asyncio.new_event_loop()
        self._thread = threading.Thread(target=self._loop.run_forever, name="stock-data-mcp", daemon=True)
        self._thread.start()
        ready: concurrent.futures.Future = concurrent.futures.Future()
        self._main = asyncio.run_coroutine_threadsafe(self._run(ready), self._loop)
        try:
            self.tools = ready.result(timeout=self.start_timeout)
        except BaseException as error:
            self._shutdown()
            reason = str(error) or type(error).__name__
            raise DataServerUnavailable(f"the stock-data server did not start ({reason})") from error
        return self

    def __exit__(self, *exc) -> None:
        self._shutdown()

    def _shutdown(self) -> None:
        loop = self._loop
        if loop is None:
            return
        if self._stop is not None:
            loop.call_soon_threadsafe(self._stop.set)
        if self._main is not None:
            try:
                self._main.result(timeout=STOP_SECONDS)
            except BaseException:  # noqa: BLE001 — a server that will not stop must not hold up the run
                self._main.cancel()
        loop.call_soon_threadsafe(loop.stop)
        if self._thread is not None:
            self._thread.join(timeout=STOP_SECONDS)
        self._loop = self._session = None

    def call(self, name: str, arguments: dict[str, Any]) -> tuple[str, list[dict[str, Any]], bool]:
        """(text, sources, is_error). Never raises: a failed call is reported in words."""
        if self._session is None or self._loop is None:
            return f"The {name} tool failed (the stock-data server is not running).", [], True
        try:
            future = asyncio.run_coroutine_threadsafe(self._session.call_tool(name, arguments), self._loop)
            result = future.result(timeout=self.call_timeout)
        except Exception as error:  # noqa: BLE001
            return f"The {name} tool failed ({error or type(error).__name__}).", [], True
        text = "\n".join(getattr(block, "text", "") for block in result.content).strip()
        if result.is_error:
            return f"The {name} tool failed ({text or 'no reason given'}).", [], True
        sources = (result.structured_content or {}).get("sources", [])
        return text, [s for s in sources if isinstance(s, dict)], False


def make_data_tools(
    server: StockDataServer, registry: SourceRegistry, limits: Limits, log: list | None = None
) -> list[BaseTool]:
    """One tool per server tool, with this specialist's own data budget, sharing the run's source table."""
    calls = 0
    lock = threading.Lock()

    def make(spec: dict[str, Any]) -> BaseTool:
        name = spec["name"]

        def run(**kwargs: Any) -> str:
            nonlocal calls
            arguments = {k: v for k, v in kwargs.items() if v is not None}
            with lock:
                if calls >= limits.max_data_calls_per_agent:
                    return f"{DATA_LIMIT_TEXT}. Use what you have."
                calls += 1
                entry = {"tool": name, "input": json.dumps(arguments)}
                if log is not None:
                    log.append(entry)
            text, sources, is_error = server.call(name, arguments)
            if is_error:
                entry["failed"] = True
                return text
            rows = []
            for source in sources:
                try:
                    source_id = registry.add(source["url"], source["title"])
                except (KeyError, TypeError, ValueError):
                    continue
                registry.add_passage(source_id, str(source.get("text", "")))
                if source.get("kind") == "data":
                    registry.mark_read(source_id)  # the whole table is here; there is no page to open
                body = f"{source['title']}\n{source['url']}\n{source.get('text', '')}"
                rows.append(f"[{source_id}]\n{untrusted(source_id, body)}")
            return "\n".join(rows) if rows else text

        return StructuredTool.from_function(
            func=run,
            name=name,
            description=spec["description"] or name,
            args_schema=spec["input_schema"],
        )

    return [make(spec) for spec in server.tools]
