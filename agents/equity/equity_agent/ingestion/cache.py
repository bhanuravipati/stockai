"""Keeps what was fetched or parsed, so a retry never asks for the same thing twice."""
import os
import re
from collections.abc import Callable
from pathlib import Path


class FetchCache:
    def __init__(self, root: Path) -> None:
        self.root = Path(root)

    def get_or_fetch(self, ticker: str, period: str, endpoint: str, fetch: Callable[[], bytes]) -> bytes:
        """The stored bytes for {ticker}_{period}_{endpoint}. A fetch that raises stores nothing."""
        # Anything unsafe in a file name is spelled out, so two different keys never share a file.
        name = "_".join(
            re.sub(r"[^A-Za-z0-9.-]", lambda m: f"%{ord(m.group()):02x}", part) for part in (ticker, period, endpoint)
        )
        path = self.root / name
        if path.exists():
            return path.read_bytes()
        data = fetch()
        self.root.mkdir(parents=True, exist_ok=True)
        partial = path.with_name(f"{name}.{os.getpid()}.tmp")
        partial.write_bytes(data)
        os.replace(partial, path)
        return data
