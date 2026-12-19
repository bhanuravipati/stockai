"""The table of contents of a run's /docs folder: the only things a citation may name."""
import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from ..schemas.findings import Citation
from .tables import TableRow

DocKind = Literal[
    "profile", "statement", "ratios", "peers", "ownership", "macro", "news", "history",
    "presentation", "annual_report", "management", "transcript", "other",
]
SUMMARY_CHARS_PER_DOC = 900


def conversions(manifest: "Manifest") -> list[tuple[str, str]]:
    """(currency, rate) for a company whose statements Yahoo gives in another currency."""
    found = (re.match(r"converted from (\w+) at ([\d.]+)", d.note) for d in manifest.docs if d.kind == "statement")
    return sorted({m.groups() for m in found if m})


def currency_note(manifest: "Manifest") -> str:
    """What everyone who reads those figures must know; empty for a company that reports in rupees."""
    return " ".join(
        f"The company's statements on Yahoo Finance are in {currency}. Rupee amounts from them are converted from {currency} at today's rate of {rate} "
        f"for every period, so they differ from the company's own rupee accounts, and growth rates are growth in {currency}."
        for currency, rate in conversions(manifest)
    )


class ManifestSection(BaseModel):
    file_path: str
    section_id: str
    title: str
    description: str = ""
    page: int | None = None
    unit: str | None = None
    basis: Literal["consolidated", "standalone"] | None = None
    entity: str | None = None


class ManifestDoc(BaseModel):
    doc_id: str
    kind: DocKind
    title: str
    period: str
    source: str = Field(description="A web address, or the name of the user's file")
    note: str = ""
    sections: list[ManifestSection]


class Rejected(BaseModel):
    what: str
    reason: str


@lru_cache(maxsize=256)
def _read(path: str, _modified: int) -> str:
    return Path(path).read_text(encoding="utf8")


class Manifest(BaseModel):
    symbol: str
    company_name: str
    exchange: str
    as_of: str
    docs: list[ManifestDoc]
    missing: list[str]
    rejected: list[Rejected]
    conflicts: list[str]

    @classmethod
    def load(cls, root: Path) -> "Manifest":
        return cls.model_validate_json((Path(root) / "manifest.json").read_text(encoding="utf8"))

    def save(self, root: Path) -> None:
        (Path(root) / "manifest.json").write_text(self.model_dump_json(indent=1), encoding="utf8")

    def find(self, file_path: str, section_id: str) -> tuple[ManifestDoc, ManifestSection] | None:
        for doc in self.docs:
            for section in doc.sections:
                if section.section_id == section_id and section.file_path == file_path:
                    return doc, section
        return None

    def has(self, citation: Citation) -> bool:
        return self.find(citation.file_path, citation.section_id) is not None

    def _file(self, citation: Citation, docs_root: Path) -> str:
        if not self.has(citation):  # also what keeps a made-up path from being opened
            raise KeyError(f"{citation.file_path} has no section {citation.section_id}")
        path = Path(docs_root) / citation.file_path.removeprefix("/docs/")
        return _read(str(path), path.stat().st_mtime_ns)

    def row(self, citation: Citation, docs_root: Path) -> TableRow | None:
        """The table row a citation names, or None when it names a piece of text."""
        if not citation.file_path.endswith(".json"):
            return None
        rows = json.loads(self._file(citation, docs_root))["rows"]
        return next(TableRow.model_validate(r) for r in rows if r["id"] == citation.section_id)

    def text(self, citation: Citation, docs_root: Path) -> str:
        if row := self.row(citation, docs_root):
            values = "; ".join(f"{k}: {'not available' if v is None else v}" for k, v in row.values.items())
            return f"{row.label} ({row.unit}) {values}"
        return self._file(citation, docs_root).split("\n\n", 1)[1]  # after the heading block

    def summary(self) -> str:
        """Short enough to read in full: what there is, what period, and what is missing."""
        out = [f"{self.company_name} ({self.exchange}: {self.symbol}), as of {self.as_of}"]
        for doc in self.docs:
            if doc.kind != "news":
                out.append(self._describe(doc))
        if news := sum(doc.kind == "news" for doc in self.docs):
            out.append(f"- [news] {news} articles in /docs/news/")
        for heading, items in (
            ("Missing", self.missing),
            ("Not used", [f"{r.what}: {r.reason}" for r in self.rejected]),
            ("Sources that disagree", self.conflicts),
        ):
            if items:
                out.append(f"{heading}:\n" + "\n".join(f"- {item}" for item in items[:12]))
        return "\n".join(out)

    @staticmethod
    def _describe(doc: ManifestDoc) -> str:
        files = sorted({s.file_path for s in doc.sections})
        is_table = files[0].endswith(".json")
        where = files[0] if is_table else f"{files[0].rsplit('/', 1)[0]}/"
        accounts = sorted({s.basis for s in doc.sections if s.basis})
        facts = ", ".join([doc.period, *accounts, f"{len(doc.sections)} {'rows' if is_table else 'sections'}"])
        names = dict.fromkeys(s.section_id if is_table else s.title.split(": ")[0][:60] for s in doc.sections)
        shown = ", ".join(names)
        if len(shown) > SUMMARY_CHARS_PER_DOC:
            shown = f"{shown[:SUMMARY_CHARS_PER_DOC].rsplit(', ', 1)[0]}, … (search for the rest)"
        note = f" — {doc.note}" if doc.note else ""
        return f"- [{doc.kind}] {doc.title} ({facts}) at {where}{note}\n  {shown}"
