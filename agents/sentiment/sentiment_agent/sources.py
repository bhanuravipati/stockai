"""The one table of pages the tools actually returned. Answers may cite only these."""
from urllib.parse import urlsplit

from .contract import Source


class SourceRegistry:
    def __init__(self, prefix: str = "s") -> None:
        self._prefix = prefix
        self._by_url: dict[str, Source] = {}

    def add(self, url: str, title: str) -> str:
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https") or not parts.netloc:
            raise ValueError(f"not a web address: {url!r}")
        if url not in self._by_url:
            self._by_url[url] = Source(id=f"{self._prefix}{len(self._by_url) + 1}", url=url, title=title or url)
        return self._by_url[url].id

    def all(self) -> list[Source]:
        return list(self._by_url.values())

    def has(self, source_id: str) -> bool:
        return any(s.id == source_id for s in self._by_url.values())
