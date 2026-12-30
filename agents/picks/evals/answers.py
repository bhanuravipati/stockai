"""How good the answers are, not only the search: the four measures of LangChain's RAG evaluation guide, done by code.

correct    the answer has the known facts (`must`: one of each group) and none of the known mistakes (`mustNot`)
grounded   every quote it gives is on the page it names
retrieval  a page that holds the answer was read
silent     nothing was passed on; better than wrong, worse than right

Run from `agents/picks`:
  .venv/Scripts/python evals/answers.py haiku          free: grades the answers saved in evals/recorded/haiku.json
  .venv/Scripts/python evals/answers.py --replay haiku-2   free: the same model answers, checked again by today's code
  .venv/Scripts/python evals/answers.py --live NAME    SPENDS AI CREDIT (about $0.05 with Haiku): asks again and saves as NAME
Add --parts for the questions of evals/parts.json: several things asked at once, and some the documents do not answer.
"""
import json
import os
import re
import sys
from pathlib import Path

from sentiment_agent.sources import SourceRegistry

from picks_agent import audit
from picks_agent.knowledge import Knowledge, Passage, _plain, ask, passages_of

PARTS = "--parts" in sys.argv
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
LIVE_TOKENS = 400_000
_QUOTE = re.compile(r'\[(s\d+)\] [^\n"]*?: "(.*?)"$', re.M | re.S)


def questions() -> list[dict]:
    return json.loads((HERE / ("parts.json" if PARTS else "answers.json")).read_text(encoding="utf-8"))


def load(folder: str) -> tuple[SourceRegistry, dict[str, str]]:
    at = ROOT / "runs" / folder
    registry = SourceRegistry.load(json.loads((at / "sources.json").read_text(encoding="utf-8")))
    pages = at / "documents" / "pages.json"
    return registry, json.loads((pages if pages.exists() else at / "pages.json").read_text(encoding="utf-8"))


def grade(q: dict, text: str, pages: list[str], registry: SourceRegistry) -> dict:
    body = re.sub(r"</?untrusted[^>]*>", "", text).strip()
    quotes = _QUOTE.findall(body)
    has = [any(re.search(p, body, re.I | re.S) for p in group) for group in q["must"]]
    if q.get("none"):  # the documents do not say, so silence is right
        verdict = "wrong" if quotes else "right"
    elif not quotes:
        verdict = "silent"
    elif any(re.search(p, body, re.I | re.S) for p in q.get("mustNot", [])):
        verdict = "wrong"
    else:
        verdict = "right" if all(has) else "partly" if any(has) else "wrong"
    return {
        "verdict": verdict,
        "grounded": all(registry.has(i) and _plain(t[:390]).strip() in _plain(registry.passage(i)) for i, t in quotes),
        "retrieval": q.get("none", False) or bool(set(pages) & set(q["pages"])),
    }


def by_code(q: dict, registry: SourceRegistry, kinds: dict[str, str]) -> str | None:
    """Questions the pipeline now settles without a model."""
    opinion = audit.audit_opinion(registry, kinds) if re.search(audit.ABOUT, q["question"], re.I) or q.get("audit") else None
    return opinion.text if opinion else None


def replay(recorded: list[dict]) -> list[dict]:
    """The same model answers through today's checks, so a change to the checks is measured free. Second searches are not replayed."""
    import picks_agent.knowledge as knowledge

    out, loaded = [], {}
    for q, r in zip(questions(), recorded):
        given = r.get("leftOut") or (r.get("refused") or [None])[-1]
        if not given:
            out.append(r)
            continue
        if q["folder"] not in loaded:
            loaded[q["folder"]] = load(q["folder"])
        registry, _ = loaded[q["folder"]]
        quotes = given.get("quotes") or _QUOTE.findall(re.sub(r"</?untrusted[^>]*>", "", r["text"]))
        said = knowledge.Found(found=True, answer=given["answer"], quotes=[{"pageId": i, "text": t} for i, t in quotes])
        text, result = knowledge.check(registry, [p for i in r["pages"] for p in _whole(registry, i)], said, {})[:2]
        out.append({**r, "text": text, "result": result})
    return out


def _whole(registry: SourceRegistry, page: str) -> list:
    first = passages_of(registry, page)[:1]
    return [Passage(p.page_id, p.title, registry.passage(page)) for p in first]


def score(recorded: list[dict]) -> list[dict]:
    rows, bases = [], {}
    answers = {r["id"]: r for r in recorded}
    for q in questions():
        if q["folder"] not in bases:
            bases[q["folder"]] = load(q["folder"])
        registry, kinds = bases[q["folder"]]
        said = answers[q["id"]]
        text = by_code(q, registry, kinds)
        pages = said["pages"] if text is None else [i for i, _ in _QUOTE.findall(text)]
        rows.append({"id": q["id"], "code": text is not None, **grade(q, text or said["text"], pages, registry)})
    return rows


def live(name: str) -> None:
    """Every answer is saved as it comes, so a run that is stopped goes on from there and pays for none twice."""
    from concurrent.futures import ThreadPoolExecutor

    from dotenv import load_dotenv
    from langchain.chat_models import init_chat_model
    from langchain_core.runnables import RunnableLambda

    from picks_agent.budget import Budget, tokens

    load_dotenv(ROOT.parents[1] / ".env")
    model, budget = init_chat_model(os.environ["SENTIMENT_MODEL"], max_retries=8), Budget(LIVE_TOKENS)
    loaded = {f: load(f) for f in {q["folder"] for q in questions()}}
    bases = {f: Knowledge(*got) for f, got in loaded.items()}

    def one(q: dict) -> dict:
        (registry, kinds), base, log = loaded[q["folder"]], bases[q["folder"]], []
        if by_code(q, registry, kinds):
            return {"id": q["id"], "text": "", "pages": [], "result": "code"}
        wanted, everything = tuple(q["kinds"]), tuple(dict.fromkeys([*q["kinds"], *kinds.values()]))
        passages = base.find([*q["words"], q["question"]], wanted)
        try:
            text = ask(
                model, registry, q["question"], passages, log, lambda other, read: base.find(other, everything, passages, read),
                lambda: base.find([*q["words"], q["question"]], wanted, group=True),
            )
        except Exception as error:  # noqa: BLE001 — the other answers are paid for
            return {"id": q["id"], "text": "", "pages": [], "result": f"crashed: {error!r}"}
        return {"id": q["id"], "text": text, **{k: v for k, v in log[0].items() if k != "question"}}

    part = HERE / "recorded" / f"{name}.part.jsonl"
    lines = part.read_text(encoding="utf-8").split("\n") if part.exists() else []
    done = {}
    for line in lines:
        try:
            row = json.loads(line)
        except ValueError:  # cut off while it was written
            continue
        if not str(row["result"]).startswith(("crashed", "failed")):
            done[row["id"]] = row
    left = [q for q in questions() if q["id"] not in done]
    if done:
        print(f"{len(done)} answers were saved before, {len(left)} to go")
    with ThreadPoolExecutor(4) as pool, part.open("a", encoding="utf-8") as file:
        file.write("\n" if lines and lines[-1] else "")
        for row in pool.map(lambda q: RunnableLambda(one).invoke(q, {"callbacks": budget.callbacks()}), left):
            done[row["id"]] = row
            file.write(json.dumps(row, ensure_ascii=False) + "\n")
            file.flush()
    (HERE / "recorded" / f"{name}.json").write_text(json.dumps([done[q["id"]] for q in questions()], ensure_ascii=False, indent=1), encoding="utf-8")
    part.unlink()
    print("tokens", tokens(budget.usage))


def main(args: list[str]) -> int:
    args = [a for a in args if a != "--parts"]
    again = args[:1] == ["--replay"]
    args = args[again:]
    if args[:1] == ["--live"]:
        args = args[1:]
        live(args[0])
    for name in args:
        recorded = json.loads((HERE / "recorded" / f"{name}.json").read_text(encoding="utf-8"))
        rows = score(replay(recorded) if again else recorded)
        count = {v: sum(r["verdict"] == v for r in rows) for v in ("right", "partly", "silent", "wrong")}
        print(f"{name}: {count}, grounded {sum(r['grounded'] for r in rows)}/{len(rows)}, retrieval {sum(r['retrieval'] for r in rows)}/{len(rows)}")
        for r in rows:
            if r["verdict"] != "right" or r["code"]:
                print(f"  {r['id']}: {r['verdict']}{' (by code)' if r['code'] else ''}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:] or ["haiku"]))
