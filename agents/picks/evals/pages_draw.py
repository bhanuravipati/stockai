"""Draws the lines that evals/pages.json asks about. No AI. python evals/pages_draw.py > evals/pages_lines.json

Pages come by a fixed seed and never from our own search, or the test would only ask what the search already finds.
One line that states a fact is taken from each page. A person or Claude then reads it and writes the question."""
import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
A, B, C, D, E = "eval-5b-2026-12-23", "eval-10-2026-12-23", "bb29ad80-015d-42f3-afc1-37c019821871", "zen-sigma-fixes-2026-12-29", "19ea6b62-183e-4831-93ec-ab0b5da27e9d"
TUNE = ["cdsl-groww-reading-2026-12-29/CDSL", "cdsl-groww-reading-2026-12-29/GROWW", f"{D}/ZENTEC", f"{D}/SIGMAADV", f"{E}/POWERINDIA", f"{E}/ICICIBANK", f"{B}/ULTRACEMCO", f"{B}/APOLLOHOSP", f"{A}/SUNPHARMA", f"{C}/SHRIPISTON"]
HELD = [f"{B}/OBEROIRLTY", f"{A}/BEL", f"{A}/BRITANNIA", "COFORGE-value4-2026-12-25/COFORGE", f"{A}/EICHERMOT", f"{C}/TENNIND"]  # as in hundred.json
F = "b8f10558-ecd2-442b-aac1-4b7f13bdd986"
# Drawn after the first search changes, and asked before the glossary was widened.
FRESH = [f"{C}/BOSCHLTD", f"{E}/QPOWER", f"{E}/MEESHO", f"{F}/HEXT", "INFY-value4-2026-12-25/INFY"]
EACH = {"annual_report": 14, "transcript": 5, "presentation": 5}
_AMOUNT = re.compile(r"\d[\d,]*(?:\.\d+)?\s?(?:%|per ?cent|crores?|cr\b|lakhs?|million|mn\b|billion|bn\b|GW|MW|years?|employees|stores|beds|countries|tonnes|MTPA|sq)", re.I)
_ROW = re.compile(r"^(?P<name>[A-Za-z][^|]{12,90}?) \| (?:Mar|FY|Sep|Q)[^|]*: \(?[\d,.]{4,}")
_DULL = re.compile(r"Companies Act|Regulation \d|Section \d|DIN|CIN|www\.|https?:|Sd/-|Moderator|^Total \||[Mm]embership|hereby|clause|pursuant", re.I)


def facts(text: str) -> list[str]:
    rows = [line.strip() for line in text.split("\n") if _ROW.match(line.strip()) and not _DULL.search(line)]
    plain = re.sub(r"\s+", " ", "\n".join(line for line in text.split("\n") if " | " not in line))
    told = [s.strip() for s in re.split(r"(?<=[a-z\d%)]\.)\s+(?=[A-Z])", plain)]
    told = [s for s in told if 60 <= len(s) <= 330 and _AMOUNT.search(s) and not _DULL.search(s) and len(re.findall(r"[a-z]{3,}", s)) >= 8]
    return told or rows


def draw() -> list[dict]:
    lines = []
    for folder in [*TUNE, *HELD, *FRESH]:
        symbol, at = folder.split("/")[1], ROOT / "runs" / folder
        texts = json.loads((at / "sources.json").read_text(encoding="utf-8"))["passages"]
        kinds, chance = json.loads((at / "documents" / "pages.json").read_text(encoding="utf-8")), random.Random(f"pages-{symbol}")
        for kind, most in EACH.items():
            pages = [p for p, k in kinds.items() if k == kind and p in texts and facts(texts[p])]
            for page in chance.sample(pages, min(most, len(pages))):
                lines.append({"id": f"{symbol}-{page}", "folder": f"runs/{folder}", "kind": kind, "page": page, "text": chance.choice(facts(texts[page]))})
    return lines


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(draw(), ensure_ascii=False, indent=1))
