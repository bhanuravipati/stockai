"""Writes a run's /docs folder and keeps the list of what is in it."""
import json
import re
import shutil
from pathlib import Path

from .manifest import DocKind, ManifestDoc, ManifestSection
from .parser import Section
from .tables import Table, slug


class DocsFolder:
    def __init__(self, root: Path) -> None:
        self.root = Path(root)
        self.docs: list[ManifestDoc] = []
        if self.root.exists():
            if any(self.root.iterdir()) and not (self.root / "manifest.json").exists():
                raise ValueError(f"{self.root} has other files in it; choose an empty folder")
            shutil.rmtree(self.root)
        self.root.mkdir(parents=True)

    def _write(self, path: str, body: str) -> str:
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(body, encoding="utf8")
        return f"/docs/{path}"

    def add_table(
        self, path: str, kind: DocKind, title: str, table: Table, source: str, *, text: str = "", note: str = "", basis=None
    ) -> None:
        body = {"title": title, "source": source, "note": note, "basis": basis, "text": text, **table.model_dump()}
        file_path = self._write(path, json.dumps(body, ensure_ascii=False, indent=1))
        ends = sorted({k for r in table.rows for k, v in r.values.items() if v is not None})
        self.docs.append(
            ManifestDoc(
                doc_id=slug(path.removesuffix(".json")), kind=kind, title=title, source=source, note=note,
                period=ends[-1] if ends else "period unknown",
                sections=[
                    ManifestSection(file_path=file_path, section_id=r.id, title=r.label, description=r.unit, unit=r.unit, basis=basis)
                    for r in table.rows
                ],
            )
        )

    def add_text(
        self, folder: str, kind: DocKind, title: str, period: str, source: str, sections: list[Section], note: str = ""
    ) -> None:
        listed = []
        for s in sections:
            heading = [
                f"# {s.title}",
                f"Source: {title}, {period}",
                f"Page: {s.page}",
                f"Unit: {s.unit or 'not stated on this page'}",
                *([f"Accounts: {s.basis}"] if s.basis else []),
                *([f"About another company: {s.entity}"] if s.entity else []),
            ]
            body = re.sub(r"\n{2,}", "\n", s.text.strip())  # the first blank line ends the heading block
            file_path = self._write(f"{folder}/{s.section_id}.md", "\n".join(heading) + f"\n\n{body}\n")
            listed.append(
                ManifestSection(
                    file_path=file_path, section_id=s.section_id, title=s.title, description=" ".join(body.split())[:120],
                    page=s.page, unit=s.unit, basis=s.basis, entity=s.entity,
                )
            )
        self.docs.append(
            ManifestDoc(doc_id=slug(folder), kind=kind, title=title, period=period, source=source, note=note, sections=listed)
        )

    def free_name(self, folder: str, name: str) -> str:
        """`name`, or `name_2` and so on when that folder already holds one."""
        n, chosen = 1, name
        while (self.root / folder / chosen).exists():
            n += 1
            chosen = f"{name}_{n}"
        return chosen
