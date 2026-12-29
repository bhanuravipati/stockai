"""The chat on the 173 labelled questions of the search evals: 14 companies, each answer's page and line known.

  .venv/Scripts/python evals/chatting_big.py search               free: whether the line reaches the reader, by where is searched
  .venv/Scripts/python evals/chatting_big.py --live NAME CAP N/M  SPENDS up to CAP tokens on share N of M, in a fixed random order
  .venv/Scripts/python evals/chatting_big.py NAME [read]          free: grades; `read` prints what a person must judge

figure   the answer has a figure of a known line: right
page     it quotes a known page, but no figure settles it       \\
other    it answers from other pages                             } a person reads these: recorded/NAME-read.json, id -> right|partly|wrong
silent   it says it found nothing                               /
"""
import json
import os
import random
import re
import sys
import time
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path[:0] = [str(ROOT), str(HERE)]
from retrieval import _load_company, _norm  # noqa: E402

SETS = ("retrieval", "holdout", "breadth", "plainwords", "plainwords2", "defence", "elsewhere")
NAMES = {"IIFL": "IIFL Finance Limited", "CGCL": "Capri Global Capital Limited"}
_NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")


def questions() -> list[dict]:
    made = [{"id": f"{name}-{n}", "set": name, **q} for name in SETS for n, q in enumerate(json.loads((HERE / f"{name}.json").read_text(encoding="utf-8")), 1)]
    random.Random(29).shuffle(made)
    return made


def figures(text: str) -> set[str]:
    """Figures that could settle an answer: not years, note numbers or small counts."""
    return {n for n in (m.rstrip(",").replace(",", "") for m in _NUMBER.findall(text)) if "." in n or (len(n) > 2 and not re.fullmatch(r"20\d\d", n))}


def grade(q: dict, reply: dict) -> str:
    parts = [p for c in reply["companies"] for p in c["parts"]]
    answer = " ".join(p["answer"] for p in parts).strip()
    if not answer:
        return "silent"
    if figures(answer) & set().union(*(figures(e["text"]) for e in q["expect"])):
        return "figure"
    return "page" if {x["pageId"] for p in parts for x in p["quotes"]} & {e["page"] for e in q["expect"]} else "other"


def search() -> None:
    from picks_agent.chat import BESIDE
    from picks_agent.knowledge import Knowledge, shown_to_reader

    bases, seen = {}, Counter()
    for q in questions():
        key = (q["symbol"], q.get("folder"), q.get("run"))
        if key not in bases:
            registry, kinds = _load_company(q)
            bases[key] = registry, Knowledge(registry, kinds), tuple(dict.fromkeys(kinds.values()))
        registry, base, every = bases[key]
        words, chosen = [*q["words"], q["question"]], tuple(q["kinds"])
        first = base.find(words, chosen)
        ways = {"chosen kinds": first, "every kind at once": base.find(words, every), "chosen, and a few of the rest": [*first, *(p for k in every if k not in chosen for p in base.find(words, (k,))[:BESIDE])]}
        for way, passages in ways.items():
            shown = shown_to_reader(registry, passages)
            seen[way] += any(p.page_id == e["page"] and _norm(e["text"]) in _norm(p.text) for p in shown for e in q["expect"])
            seen[way, "chars"] += sum(len(p.text) for p in shown)
    n = len(questions())
    for way in ways:
        print(f"{way:32} {seen[way]}/{n}  {seen[way] / n:.0%}  {seen[way, 'chars'] // n} characters")


def live(name: str, cap: int, share: str) -> None:
    import tempfile

    from dotenv import load_dotenv

    from picks_agent.budget import Budget, tokens
    from picks_agent.chat import ChatRequest, reply
    from picks_agent.models import make_model

    load_dotenv(ROOT.parents[1] / ".env")
    model = make_model(os.environ.get("PICKS_READER_MODEL") or os.environ.get("PICKS_MODEL") or os.environ["SENTIMENT_MODEL"])
    mine, of = map(int, share.split("/"))
    file, spent, longest = HERE / "recorded" / f"{name}-{mine}.json", 0, 30_000
    done = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
    with tempfile.TemporaryDirectory() as temp:
        for q in questions()[mine - 1::of]:
            if q["id"] in done:
                continue
            if spent + longest > cap:
                break
            folder = Path(temp) / f"r{abs(hash((q['symbol'], q.get('folder'), q.get('run'))))}"
            if not folder.exists():
                registry, kinds = _load_company(q)
                (folder / q["symbol"] / "documents").mkdir(parents=True)
                (folder / q["symbol"] / "sources.json").write_text(json.dumps(registry.dump()), encoding="utf-8")
                (folder / q["symbol"] / "documents" / "pages.json").write_text(json.dumps(kinds), encoding="utf-8")
                (folder / "input.json").write_text(json.dumps({"companies": [{"symbol": q["symbol"], "name": NAMES.get(q["symbol"], q["symbol"])}]}), encoding="utf-8")
            budget, start = Budget(120_000), time.monotonic()
            request = ChatRequest.model_validate({"runId": folder.name, "companies": [q["symbol"]], "question": q["question"][:500]})
            try:
                said = reply(request, Path(temp), model, model, budget)
            except Exception as error:  # noqa: BLE001 — kept, so that failures are counted
                said = {"message": f"failed: {error!r}", "leftOut": [], "companies": []}
            used = tokens(budget.usage)[0]
            spent, longest = spent + used, max(longest, used)
            done[q["id"]] = {"reply": said, "seconds": round(time.monotonic() - start), "tokens": used}
            file.write_text(json.dumps(done, ensure_ascii=False, indent=1), encoding="utf-8")
    print("tokens", spent, "questions", len(done))


def report(name: str, reading: bool) -> None:
    recorded = json.loads((HERE / "recorded" / f"{name}.json").read_text(encoding="utf-8"))
    judged = HERE / "recorded" / f"{name}-read.json"
    read = json.loads(judged.read_text(encoding="utf-8")) if judged.exists() else {}
    rows = [(q, g := grade(q, recorded[q["id"]]["reply"]), read.get(q["id"], "right" if g == "figure" else "unread")) for q in questions() if q["id"] in recorded]
    print(f"{name}: {len(rows)} questions; by code {dict(Counter(g for _, g, _ in rows))}; judged {dict(Counter(v for *_, v in rows))}")
    for by in ("set", "symbol", "wording"):
        groups = {}
        for q, _, v in rows:
            groups.setdefault(q.get(by, "-"), []).append(v == "right")
        print(f"  by {by}: " + ", ".join(f"{k} {sum(v)}/{len(v)}" for k, v in sorted(groups.items())))
    times = sorted(r["seconds"] for r in recorded.values())
    print(f"  seconds: middle {times[len(times) // 2]}, longest {times[-1]}; tokens {sum(r['tokens'] for r in recorded.values()):,}")
    for q, g, v in rows if reading else []:
        print(f"\n## {q['id']} {q['symbol']} [{g}/{v}] {q['question']}")
        print("   KNOWN:", " || ".join(f"{e['page']}: {e['text'][:200]}" for e in q["expect"][:4]))
        said = recorded[q["id"]]["reply"]
        for p in [p for c in said["companies"] for p in c["parts"]]:
            print(f"   SAID ({p['status']}): {p['answer'][:600]} | missing: {p['missing'][:120]} | {[x['pageId'] for x in p['quotes']]}")
        if said["message"]:
            print("   MESSAGE:", said["message"])


if __name__ == "__main__":
    args = sys.argv[1:]
    if args[0] == "search":
        search()
    elif args[0] == "--live":
        live(args[1], int(args[2]), args[3])
    else:
        report(args[0], "read" in args)
