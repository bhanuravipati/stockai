"""Keyword search over the sections of a run's documents. No embeddings: exact terms and figures matter here."""
import math
import re
from collections import Counter

from ..ingestion.manifest import Manifest, ManifestDoc, ManifestSection
from ..schemas.findings import Citation

MAX_HITS = 5
WINDOW = 2400

_COMMON = set("a an and are as at by for from in is it of on or that the to was were what which with how did does do".split())


def _words(text: str) -> list[str]:
    # A trailing s is dropped so "margins" finds "margin".
    return [w[:-1] if len(w) > 3 and w.endswith("s") and not w.endswith("ss") else w for w in re.findall(r"[a-z0-9]+", text.lower())]


Candidate = tuple[ManifestDoc, ManifestSection, str]


def candidates(manifest: Manifest, docs_root, folders: tuple[str, ...]) -> list[Candidate]:
    found = []
    for doc in manifest.docs:
        for section in doc.sections:
            if section.file_path.endswith(".md") and section.file_path.removeprefix("/docs/").split("/", 1)[0] in folders:
                cite = Citation(file_path=section.file_path, section_id=section.section_id, excerpt="")
                found.append((doc, section, manifest.text(cite, docs_root)))
    return found


def search(query: str, pool: list[Candidate]) -> list[Candidate]:
    """The best sections, by how rare and how frequent the query's words are (BM25), with titles counted more."""
    terms = set(_words(query)) - _COMMON
    counted = [Counter(_words(text) + _words(section.title) * 3) for _, section, text in pool]
    if not terms or not pool:
        return []
    average = sum(sum(c.values()) for c in counted) / len(pool)
    spread = {t: sum(t in c for c in counted) for t in terms}
    phrase = " ".join(_words(query))

    def score(i: int) -> float:
        counts = counted[i]
        length = 0.25 + 0.75 * sum(counts.values()) / average
        total = sum(
            math.log(1 + (len(pool) - spread[t] + 0.5) / (spread[t] + 0.5)) * counts[t] * 2.5 / (counts[t] + 1.5 * length)
            for t in terms
            if counts[t]
        )
        return total * (1.5 if len(terms) > 1 and phrase in " ".join(_words(pool[i][2])) else 1)

    ranked = sorted(((score(i), -i) for i in range(len(pool))), reverse=True)
    return [pool[-i] for value, i in ranked[:MAX_HITS] if value > 0]


def window(text: str, query: str) -> str:
    """The part of a long page with the most query words, cut at line ends."""
    if len(text) <= WINDOW:
        return text
    terms = set(_words(query)) - _COMMON
    lines = text.split("\n")
    sizes = [len(line) + 1 for line in lines]
    hits = [len(terms & set(_words(line))) for line in lines]
    best, start, size, count, end = (-1, 0, 0), 0, 0, 0, 0
    for end in range(len(lines)):
        size += sizes[end]
        count += hits[end]
        while size > WINDOW and start < end:
            size -= sizes[start]
            count -= hits[start]
            start += 1
        if count > best[0]:
            best = (count, start, end)
    shown = "\n".join(lines[best[1] : best[2] + 1])[:WINDOW]
    return f"{'[…]\n' if best[1] else ''}{shown}{'\n[…]' if best[2] < len(lines) - 1 else ''}"
