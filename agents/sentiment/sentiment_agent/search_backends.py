"""Where search results and page text come from. Swap this to change search service."""
import ipaddress
import socket
import ssl
import time
from html.parser import HTMLParser
from typing import Protocol
from urllib.parse import urljoin, urlsplit

import httpx
import truststore
from ddgs import DDGS
from ddgs.exceptions import DDGSException

MAX_REDIRECTS = 5
MAX_PAGE_BYTES = 2_000_000
DOWNLOAD_SECONDS = 240  # a company's own site sent a 5.5 MB deck at 29 KB a second
SECOND_TRY = "google,yahoo,yandex"  # engines that still answered on 23 December 2026, when the others gave nothing


class SearchBackend(Protocol):
    def search(self, query: str) -> list[dict[str, str]]:
        """Results as {title, url, snippet}. Raises when the search itself fails."""
        ...

    def fetch(self, url: str) -> str:
        """Readable text of one page. Raises when it cannot be read."""
        ...


def is_public_url(url: str) -> bool:
    """False for anything that resolves to this machine or a private network."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return False
    try:
        infos = socket.getaddrinfo(parts.hostname, None)
    except OSError:
        return False
    return all(ipaddress.ip_address(info[4][0]).is_global for info in infos)


class _Text(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.parts: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript"):
            self._skip += 1

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript") and self._skip:
            self._skip -= 1

    def handle_data(self, data):
        if not self._skip and data.strip():
            self.parts.append(data.strip())


def html_to_text(html: str) -> str:
    parser = _Text()
    parser.feed(html)
    return "\n".join(parser.parts)


class DuckDuckGoBackend:
    """Needs no key. Fine for local use; replace before going live."""

    def _ask(self, query: str, **engines) -> list[dict[str, str]]:
        try:
            rows = DDGS().text(query, region="in-en", max_results=8, **engines)
            # Some engines give their own "/go/v1/..." redirects, which cannot be opened.
            return [r for r in rows if r.get("href", "").lower().startswith(("http://", "https://"))]
        except DDGSException as error:
            if str(error) == "No results found.":
                return []
            raise

    def search(self, query: str) -> list[dict[str, str]]:
        rows = self._ask(query) or self._ask(query, backend=SECOND_TRY)  # a blocked engine also says it found nothing
        return [{"title": r.get("title", ""), "url": r.get("href", ""), "snippet": r.get("body", "")} for r in rows]

    def fetch_bytes(self, url: str, max_bytes: int, transport: httpx.BaseTransport | None = None) -> bytes:
        """A whole file, such as a PDF. Every redirect is checked; too big or too slow is an error, never a part."""
        try:
            return self._whole(url, max_bytes, {"transport": transport})
        except httpx.ConnectError as error:
            if transport or "CERTIFICATE_VERIFY_FAILED" not in str(error):
                raise
            # Some sites leave out a link of their certificate chain. The computer's own check, the one browsers use, can fetch it. Never unchecked.
            return self._whole(url, max_bytes, {"verify": truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)})

    def _whole(self, url: str, max_bytes: int, options: dict) -> bytes:
        deadline = time.monotonic() + DOWNLOAD_SECONDS
        headers = {"User-Agent": "Mozilla/5.0 (research client)"}
        with httpx.Client(timeout=20, headers=headers, **options) as client:
            for _ in range(MAX_REDIRECTS + 1):
                if time.monotonic() > deadline:
                    raise ValueError("the download took too long")
                if not is_public_url(url):
                    raise ValueError("address is not public")
                with client.stream("GET", url) as response:
                    if response.is_redirect:
                        if not (target := response.headers.get("location")):
                            raise ValueError("the site sent a redirect to nowhere")
                        url = urljoin(url, target)
                        continue
                    response.raise_for_status()
                    body = bytearray()
                    for chunk in response.iter_bytes():
                        body += chunk
                        if len(body) > max_bytes:
                            raise ValueError("the file is bigger than the limit")
                        if time.monotonic() > deadline:
                            raise ValueError("the download took too long")
                    return bytes(body)
        raise ValueError("too many redirects")

    def fetch(self, url: str) -> str:
        headers = {"User-Agent": "Mozilla/5.0 (research client)"}
        with httpx.Client(timeout=20, headers=headers) as client:
            for _ in range(MAX_REDIRECTS + 1):
                if not is_public_url(url):
                    raise ValueError("address is not public")
                with client.stream("GET", url) as response:
                    if response.is_redirect:
                        url = urljoin(url, response.headers["location"])
                        continue
                    response.raise_for_status()
                    kind = response.headers.get("content-type", "")
                    if not kind.startswith("text/"):
                        raise ValueError(f"not a text page ({kind})")
                    body = b""
                    for chunk in response.iter_bytes():
                        body += chunk
                        if len(body) > MAX_PAGE_BYTES:
                            break
                    text = body.decode(response.encoding or "utf-8", errors="replace")
                    return html_to_text(text) if "html" in kind else text
        raise ValueError("too many redirects")
