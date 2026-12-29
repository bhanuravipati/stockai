"""The auditor's opinion, read by code. Its wording is fixed by the auditing standards, so nothing needs to be judged:
a model once called a clean opinion "not clean" because of a separate remark on back-ups."""
import re
from dataclasses import dataclass

from sentiment_agent.sources import SourceRegistry

NEAR = 8  # pages of one auditor's report
_ACCOUNTS = r"aforesaid\s+(?:(?P<basis>consolidated|standalone)\s+)?(?:ind\s+as\s+)?financial\s+statements"
_GIVES = re.compile(rf"in\s+our\s+opinion(?P<before>(?:(?!in\s+our\s+opinion).){{0,900}}?){_ACCOUNTS}.{{0,400}}?(?P<verdict>(?:do(?:es)?\s+not\s+)?give\s+a\s+true\s+and\s+fair\s+view)", re.I | re.S)
_NONE = re.compile(r"do\s+not\s+express\s+an\s+opinion\s+on\s+the\s+(?:accompanying|aforesaid)\s+(?:(?P<basis>consolidated|standalone)\s+)?(?:ind\s+as\s+)?financial\s+statements", re.I)
_EXCEPT = re.compile(r"except\s+for\s+the\s+(?:possible\s+)?effects?", re.I)
_HEADING = re.compile(r"^\s*(?:basis\s+(?:for|of)\s+)?(?:qualified|adverse|disclaimer\s+of)\s+opinion\s*:?\s*$", re.I | re.M)
_ALSO = [
    ("doubt about whether it can keep going (going concern)", re.compile(r"^\s*material\s+uncertainty\s+relat(?:ed|ing)\s+to\s+going\s+concern.{0,250}", re.I | re.M | re.S)),
    ("a matter the auditor points to without changing the opinion", re.compile(r"^\s*emphasis\s+of\s+matters?\b.{0,250}", re.I | re.M | re.S)),
    ("a remark on record-keeping, such as back-ups or audit trail, which is separate from the opinion on the figures", re.compile(r"except\s+for\s+the\s+matters?\s+stated\s+in.{0,120}?rule\s+11\s*\(g\)", re.I | re.S)),
]
ABOUT = r"\baudit\w*\b[^.?]{0,60}\b(?:opinions?|qualif\w+|clean|modif\w+|sign\W?off)\b|\b(?:opinions?|qualif\w+|clean|unmodified)\b[^.?]{0,40}\baudit|true and fair|emphasis of matter"


@dataclass(frozen=True)
class Opinion:
    clean: bool
    text: str
    pages: list[str]


def _short(text: str, most: int = 330) -> str:
    return re.sub(r"\s+", " ", text).strip()[:most]


def audit_opinion(registry: SourceRegistry, page_kinds: dict[str, str]) -> Opinion | None:
    """What the auditor's own report says, with its page. None when no opinion was found: then nothing is known."""
    pages = [i for i, kind in page_kinds.items() if kind == "annual_report" and registry.has(i)]
    titles = {s.id: s.title for s in registry.all()}
    found, also = [], {}
    for at, page in enumerate(pages):
        text = registry.passage(page)
        given, refused = _GIVES.search(text), _NONE.search(text)
        if not (hit := given or refused):
            continue
        spoiled = refused or _HEADING.search(text) or _EXCEPT.search(given["before"]) or not given["verdict"].lower().startswith("give")
        basis = (hit["basis"] or "standalone").lower()  # a report that does not say is on the company itself
        start = given.start("verdict") - 250 if given and not spoiled else hit.start()
        found.append((basis != "consolidated", basis, not spoiled, page, _short(text[max(start, hit.start()):])))
        for near in pages[at : at + NEAR]:
            for what, pattern in _ALSO:
                if what not in also and (m := pattern.search(registry.passage(near))):
                    also[what] = f'Also: {what}. [{near}] {titles[near]}: "{_short(m[0], 250)}"'
    if not found:
        return None
    lines = []
    for _, basis, clean, page, quote in sorted(found, key=lambda f: f[0]):
        verdict = "clean (unmodified)" if clean else "not clean (qualified, adverse or withheld)"
        lines.append(f'The auditor\'s opinion on the {basis} accounts is {verdict}. [{page}] {titles[page]}: "{quote}"')
    return Opinion(all(f[2] for f in found), "\n".join([*lines, *also.values()]), [f[3] for f in sorted(found, key=lambda f: f[0])])
