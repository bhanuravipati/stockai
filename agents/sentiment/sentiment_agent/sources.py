"""The one table of pages the tools actually returned. Answers may cite only these."""
import threading
from urllib.parse import urlsplit

from .contract import Source

PASSAGE_CHARS = 8000


class SourceRegistry:
    def __init__(self, prefix: str = "s") -> None:
        self._prefix = prefix
        # Specialists run on parallel threads and share this table.
        self._lock = threading.Lock()
        self._by_url: dict[str, Source] = {}
        self._passages: dict[str, str] = {}
        self._read: set[str] = set()

    def add(self, url: str, title: str) -> str:
        parts = urlsplit(url)
        # file: names one of the user's own documents. It is shown as text, never as a link.
        local = parts.scheme == "file" and parts.path and not parts.netloc
        if not local and (parts.scheme not in ("http", "https") or not parts.netloc):
            raise ValueError(f"not a web address: {url!r}")
        with self._lock:
            if url not in self._by_url:
                self._by_url[url] = Source(id=f"{self._prefix}{len(self._by_url) + 1}", url=url, title=title or url)
            return self._by_url[url].id

    def dump(self) -> dict:
        """The whole table as plain data, so a saved step can be picked up by a later process."""
        with self._lock:
            return {
                "prefix": self._prefix,
                "sources": [s.model_dump() for s in self._by_url.values()],
                "passages": dict(self._passages),
                "read": sorted(self._read),
            }

    @classmethod
    def load(cls, data: dict) -> "SourceRegistry":
        registry = cls(data["prefix"])
        registry._by_url = {s["url"]: Source.model_validate(s) for s in data["sources"]}
        registry._passages = dict(data["passages"])
        registry._read = set(data["read"])
        return registry

    def add_passage(self, source_id: str, text: str) -> None:
        """What was read from a page. The longest is kept, so a fetched page beats a snippet."""
        with self._lock:
            if len(text[:PASSAGE_CHARS]) > len(self._passages.get(source_id, "")):
                self._passages[source_id] = text[:PASSAGE_CHARS]

    def passage(self, source_id: str) -> str:
        return self._passages.get(source_id, "")

    def mark_read(self, source_id: str) -> None:
        """The page itself was opened, not only listed in a search."""
        self._read.add(source_id)

    def was_read(self, source_id: str) -> bool:
        return source_id in self._read

    def url(self, source_id: str) -> str | None:
        return next((s.url for s in self._by_url.values() if s.id == source_id), None)

    def all(self) -> list[Source]:
        return list(self._by_url.values())

    def has(self, source_id: str) -> bool:
        return any(s.id == source_id for s in self._by_url.values())
