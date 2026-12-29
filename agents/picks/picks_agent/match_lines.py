"""Run as its own small program by grep.py, so that a pattern that never ends can be stopped. Python's own search cannot be.

In: {"pattern", "pages": [[page id, text]]}. Out: {"found": [[page id, line]]} or {"error"}. Standard library only.
"""
import json
import re
import sys


def matching(pattern: str, pages: list) -> list:
    """Every line that matches. A match over a line break gives both lines."""
    wanted = re.compile(pattern, re.I)
    if wanted.search(""):
        raise ValueError("it matches every line")
    found = []
    for page, text in pages:
        lines = [line.strip() for line in text.split("\n") if line.strip()]
        hit = [bool(wanted.search(line)) for line in lines]
        for at, line in enumerate(lines):
            if hit[at]:
                found.append([page, line])
            elif at + 1 < len(lines) and not hit[at + 1] and wanted.search(both := f"{line} {lines[at + 1]}"):
                found.append([page, both])
    return found


if __name__ == "__main__":
    asked = json.loads(sys.stdin.buffer.read())
    try:
        answer = {"found": matching(asked["pattern"], asked["pages"])}
    except (re.error, ValueError, OverflowError, RecursionError) as error:
        answer = {"error": f"not a valid pattern: {error}"}
    sys.stdout.buffer.write(json.dumps(answer).encode("utf-8"))
