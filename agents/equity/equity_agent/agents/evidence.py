"""The verified findings as a numbered list that a model can name items from."""
import re
from collections.abc import Sequence

from pydantic import Field

from ..schemas.base import Strict
from ..schemas.findings import CLAIM_FIELDS, Citation, Claim, Findings, MetricRecord
from ..schemas.score import ScoreWarning
from .verifier import Verifier


class Point(Strict):
    text: str
    uses: list[str] = Field(min_length=1, description="Ids of the evidence this rests on, such as M3 or C1")


class Evidence:
    """The verified findings as a numbered list, so the writer names an id instead of retyping a citation."""

    def __init__(self, kept: dict[str, Findings], verifier: Verifier) -> None:
        self.verifier = verifier
        self.metrics: dict[str, MetricRecord] = {}
        self.citations: dict[str, list[Citation]] = {}
        self.lines: list[str] = []
        metrics = [(d, m) for d, f in kept.items() for m in f.metrics]
        for i, (domain, m) in enumerate(metrics, 1):
            self.metrics[f"M{i}"] = m
            whose = f", {m.entity}" if m.entity else ""
            basis = "" if m.basis == "not_applicable" else f", accounts {m.basis.replace('_', ' ')}"
            self._add(f"M{i}", f"{m.name}: {m.value:g} {m.unit}, {m.period}{basis}{whose}", [m.citation, *m.input_citations])
        claims = [(d, c) for d, f in kept.items() for field in CLAIM_FIELDS for c in getattr(f, field, [])]
        for i, (domain, c) in enumerate(claims, 1):
            self._add(f"C{i}", f"({domain}) {c.text}", c.citations)
        for i, d in enumerate((d for f in kept.values() for d in getattr(f, "drivers", [])), 1):
            self._add(f"D{i}", f"{d.name}, a {d.direction}: {d.transmission}", d.citations)
        for i, g in enumerate((g for f in kept.values() for g in getattr(f, "guidance", [])), 1):
            self._add(f"G{i}", f"{g.speaker}, {g.quarter}, about {g.period}: {g.statement}", g.citations)

    def _add(self, name: str, line: str, citations: list[Citation]) -> None:
        self.citations[name] = citations
        places = []
        for c in citations:
            doc, section = self.verifier.manifest.find(c.file_path, c.section_id)
            places.append(doc.title + (f", page {section.page}" if section.page else ""))
        self.lines.append(f"{name}. {line} (from {'; '.join(dict.fromkeys(places))})")

    def warn(self, warnings: Sequence[ScoreWarning]) -> None:
        """Adds what the code itself found alarming, so the writer can cite it like anything else."""
        for i, w in enumerate(warnings, 1):
            self._add(f"W{i}", f"SERIOUS WARNING: {w.text}", w.citations)

    def claim(self, point: Point) -> tuple[Claim | None, str | None]:
        if wrong := self.named(point.text):
            return None, wrong
        uses = [u for u in dict.fromkeys(u.strip() for u in point.uses) if u in self.citations]
        if not uses:
            return None, "its ids are not in the evidence"
        cited = list({(c.file_path, c.section_id, c.excerpt): c for u in uses for c in self.citations[u]}.values())
        if wrong := self.verifier.sentence(point.text, cited, [self.metrics[u] for u in uses if u in self.metrics]):
            return None, wrong
        return Claim(text=point.text, citations=cited), None

    def named(self, text: str) -> str | None:
        ids = [w for w in re.findall(r"\b[A-Z]\d+\b", text) if w in self.citations]
        return f"the reader does not know what {ids[0]} is; put ids in uses only" if ids else None

    def loose(self, text: str) -> str | None:
        """What is wrong with a sentence that names no evidence: a figure found nowhere in it."""
        return self.named(text) or self.verifier.sentence(text, [c for cited in self.citations.values() for c in cited], list(self.metrics.values()), cites=False)
