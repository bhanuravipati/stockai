"""Adds questions written by hand to evals/pages_asked.json. Lines of "ID question" on stdin. No AI."""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.stdin.reconfigure(encoding="utf-8")
known = {x["id"] for x in json.loads((HERE / "pages_lines.json").read_text(encoding="utf-8"))}
at = HERE / "pages_asked.json"
asked = json.loads(at.read_text(encoding="utf-8")) if at.exists() else {}
for line in filter(str.strip, sys.stdin):
    name, question = line.strip().split(" ", 1)
    if name not in known:
        sys.exit(f"no such line: {name}")
    asked[name] = question
at.write_text(json.dumps(asked, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
print(len(asked), "questions")
