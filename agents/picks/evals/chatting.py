"""How good "Ask the documents" is as a whole: the plan, the search, the reading, and what the person is told.

For each company of a question (evals/chat.json):
right     the answer has the known facts, or rightly says nothing is there
partly    some of the facts
silent    "not found" although it is there; `shown` when the closest lines had it
wrong     another fact, or an answer where the documents have none
dropped   the company was not searched; `extra` when one was that should not be
A question for a fixed sentence (advice, our report, anything else) is right only with that sentence.

Run from `agents/picks`:
  .venv/Scripts/python evals/chatting.py                free: every expected fact stands on the page it names
  .venv/Scripts/python evals/chatting.py NAME ...       free: grades evals/recorded/NAME.json
  .venv/Scripts/python evals/chatting.py --live NAME [id ...]   SPENDS AI CREDIT (about 1 million tokens for all): asks and saves as NAME
chat-1 and chat-2 are real replies from before two fixes of 29 Dec 2026, chat-3 from after them.
"""
import json
import re
import sys
import time
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path[:0] = [str(ROOT)]
from picks_agent.chat import FIXED, Library  # noqa: E402

GOOD = ("right",)
LIVE_TOKENS = 1_500_000


def questions() -> list[dict]:
    return json.loads((HERE / "chat.json").read_text(encoding="utf-8"))


def _has(patterns: list[str], text: str) -> bool:
    return any(re.search(p, text, re.I | re.S) for p in patterns)


def grade_company(expect: dict, company: dict | None) -> str:
    if company is None:
        return "dropped"
    answer = " ".join(p["answer"] for p in company["parts"]).strip()
    if expect.get("none"):
        return "wrong" if answer else "right"
    if not answer:
        quoted = " ".join(q["text"] for p in company["parts"] for q in p["quotes"])
        return "silent, shown" if all(_has(m, quoted) for m in expect["must"]) else "silent"
    if _has(expect.get("mustNot", []), answer):
        return "wrong"
    has = [_has(m, answer) for m in expect["must"]]
    return "right" if all(has) else "partly" if any(has) else "wrong"


def grade(q: dict, reply: dict) -> dict[str, str]:
    """Company (or "message") → verdict."""
    if q["about"] != "documents":
        return {"message": "right" if reply["message"] == FIXED[q["about"]] else "wrong"}
    if reply["message"] and not reply["companies"]:
        return {symbol: "dropped" for symbol in q["expect"]}
    said = {"message": "right" if reply["message"] == FIXED["advice"] else "wrong"} if q.get("adviceToo") or reply["message"] else {}
    if said and not q.get("adviceToo"):
        said = {"message": "extra"}
    got = {c["symbol"]: c for c in reply["companies"]}
    return {**said, **{s: grade_company(e, got.get(s)) for s, e in q["expect"].items()}, **{s: "extra" for s in got if s not in q["expect"]}}


def unproved_gold() -> list[str]:
    """Expected facts that are not on their page, which would make the grades worthless."""
    libraries, bad = {}, []
    for q in questions():
        for symbol, expect in q["expect"].items():
            if expect.get("none"):
                continue
            key = (q["run"], symbol)
            if key not in libraries:
                libraries[key] = Library(ROOT / "runs" / q["run"] / symbol)
            library = libraries[key]
            text = " ".join(library.registry.passage(p) for p in expect["pages"] if p in library.kinds)
            bad += [f"{q['id']} {symbol}: {m}" for m in expect["must"] if not _has(m, text)]
    return bad


def live(name: str, only: list[str]) -> None:
    import os

    from dotenv import load_dotenv

    from picks_agent.budget import Budget, tokens
    from picks_agent.chat import ChatRequest, reply
    from picks_agent.models import make_model

    load_dotenv(ROOT.parents[1] / ".env")
    model = make_model(os.environ.get("PICKS_READER_MODEL") or os.environ.get("PICKS_MODEL") or os.environ["SENTIMENT_MODEL"])
    file, spent = HERE / "recorded" / f"{name}.json", 0
    done = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
    for q in questions():
        if (only and q["id"] not in only) or q["id"] in done or spent >= LIVE_TOKENS:
            continue
        budget, start = Budget(400_000), time.monotonic()
        request = ChatRequest.model_validate({"runId": q["run"], **{k: q[k] for k in ("companies", "question", "history")}})
        try:
            said = reply(request, ROOT / "runs", model, model, budget)
        except Exception as error:  # noqa: BLE001 — the others are still worth asking
            print(f"{q['id']}: failed, {error!r}")
            continue
        used = tokens(budget.usage)[0]
        spent += used
        done[q["id"]] = {"reply": said, "seconds": round(time.monotonic() - start), "tokens": used}
        file.write_text(json.dumps(done, ensure_ascii=False, indent=1), encoding="utf-8")  # after each: it is paid for
    print("tokens", spent)


_UNTIDY = re.compile(r"\bwait\b|\bpassages?\b|\bs\d{1,3}\b", re.I)
_DENIES = re.compile(r"\bnot (?:given|stated|shown|separately)\b|\bdo(?:es)? not (?:give|state|show)\b", re.I)


def untidy(reply: dict) -> list[str]:
    """Answers that talk to themselves, or say a thing is not given. The facts may still be right."""
    return [f"{c['symbol']}: {m[0]}" for c in reply["companies"] for p in c["parts"] if (m := _UNTIDY.search(p["answer"]) or _DENIES.search(p["answer"]))]


def report(name: str) -> None:
    recorded = json.loads((HERE / "recorded" / f"{name}.json").read_text(encoding="utf-8"))
    rows = [(q, grade(q, recorded[q["id"]]["reply"])) for q in questions() if q["id"] in recorded]
    count = Counter(v for _, verdicts in rows for v in verdicts.values())
    looks = sum("second look" in n for r in recorded.values() for c in r["reply"]["companies"] for p in c["parts"] for n in p["notes"])
    print(f"{name}: {len(rows)} questions, {sum(count.values())} answers: {dict(count)}; found by pattern: {looks}")
    for q, verdicts in rows:
        if off := {k: v for k, v in verdicts.items() if v not in GOOD}:
            print(f"  {q['id']} ({q['tests']}): {off}")
    if messy := {q["id"]: found for q, _ in rows if (found := untidy(recorded[q["id"]]["reply"]))}:
        print(f"  untidy wording in {len(messy)} questions: {messy}")
    if times := sorted(r["seconds"] for r in recorded.values() if "seconds" in r):
        print(f"  seconds: middle {times[len(times) // 2]}, longest {times[-1]}; tokens {sum(r.get('tokens', 0) for r in recorded.values()):,}")


def main(args: list[str]) -> int:
    if bad := unproved_gold():
        print("Expected facts not on their page:", *bad, sep="\n  ")
        return 1
    print(f"{len(questions())} questions, every expected fact is on its page.")
    if args[:1] == ["--live"]:
        live(args[1], args[2:])
        args = args[1:2]
    for name in args:
        report(name)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
