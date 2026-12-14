"""Every reason and red flag is read against the pages it cites. Unsupported ones go."""
import re
from concurrent.futures import ThreadPoolExecutor

from langchain.agents import create_agent
from langchain.agents.middleware import ModelCallLimitMiddleware
from langchain.agents.structured_output import ToolStrategy
from pydantic import field_validator

from .contract import Answer, RedFlag, Wire, parse_json_text
from .prompts import REVIEWER
from .search_backends import SearchBackend
from .sources import SourceRegistry
from .tools import untrusted

BATCH = 8
PAGE_CHARS = 7000
# Page text per reviewer call, so a run citing many pages stays inside the model's context.
PAGE_BUDGET = 60_000
# A shortened reason must read as a fact about the company, not as notes on the checking.
CHECKING_TALK = re.compile(r"passages?|not supported|unsupported|unverified|\bthe claim\b|cited (?:page|source)", re.I)


# What each red-flag type claims, so the reviewer judges the problem and not just the event.
FLAG_MEANS = {
    "auditor": "auditor resignation or qualified accounts",
    "fraud_action": "regulatory action for fraud or manipulation",
    "default_or_downgrade": "loan default or sharp rating downgrade",
    "promoter_pledge": "high and rising promoter share pledge",
}


class ReviewItem(Wire):
    id: str
    supported: bool
    supported_part: str = ""
    why: str = ""
    same_as: str = ""


class ReviewVerdicts(Wire):
    """One verdict per claim."""

    items: list[ReviewItem]

    _from_text = field_validator("items", mode="before")(parse_json_text)


def _key(claim_id: str) -> str:
    """Models sometimes drop the "a:" or change the case when echoing an id."""
    return claim_id.strip().lower().removeprefix("a:")


def _read_pages(ids, registry: SourceRegistry, backend: SearchBackend) -> None:
    """Opens cited pages the researcher only saw as a search snippet. A page that fails stays a snippet."""

    def read(source_id: str) -> None:
        try:
            page = backend.fetch(registry.url(source_id))
        except Exception:
            return
        registry.add_passage(source_id, f"{registry.passage(source_id)}\n\n{page[:PAGE_CHARS]}")

    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(read, [i for i in ids if not registry.was_read(i)]))


def _batches(claims, registry: SourceRegistry):
    """Up to BATCH claims a call, closed early once their pages would pass PAGE_BUDGET."""
    batch, pages, size = [], set(), 0
    for claim in claims:
        extra = sum(len(registry.passage(i)) for i in claim[2] if i not in pages)
        # Red flags start their own batch, so the reviewer sees them together and can spot repeats.
        new_kind = batch and claim[0].startswith("f:") and not batch[-1][0].startswith("f:")
        if batch and (new_kind or len(batch) == BATCH or size + extra > PAGE_BUDGET):
            yield batch
            batch, pages, size = [], set(), 0
            extra = sum(len(registry.passage(i)) for i in claim[2])
        batch.append(claim)
        pages.update(claim[2])
        size += extra
    if batch:
        yield batch


def _verdicts(claims: list[tuple[str, str, list[str]]], registry, model, callbacks) -> dict[str, ReviewItem]:
    agent = create_agent(
        model,
        [],
        system_prompt=REVIEWER,
        middleware=[ModelCallLimitMiddleware(run_limit=4, exit_behavior="error")],
        response_format=ToolStrategy(ReviewVerdicts),
    )
    found: dict[str, ReviewItem] = {}
    for batch in _batches(claims, registry):
        listed = "\n".join(f"- id {cid} (cites {', '.join(ids)}): {text}" for cid, text, ids in batch)
        cited = dict.fromkeys(i for _, _, ids in batch for i in ids)
        pages = "\n\n".join(untrusted(i, registry.passage(i)) for i in cited)
        state = agent.invoke(
            {"messages": [{"role": "user", "content": f"Claims:\n{listed}\n\nPages:\n{pages}"}]},
            {"callbacks": callbacks},
        )
        found.update({_key(item.id): item for item in state["structured_response"].items})
    return found


def review_with_trims(
    answers: list[Answer],
    red_flags: list[RedFlag],
    registry: SourceRegistry,
    model,
    callbacks: list | None = None,
    backend: SearchBackend | None = None,
) -> tuple[list[Answer], list[RedFlag], list[dict], list[dict]]:
    """The answers and red flags as checked, the claims removed and the claims cut down to what the pages say."""
    claims = [(f"a:{a.question_id}", a.reason, a.source_ids) for a in answers if a.score is not None]
    flag_claims = [(f"f:{n}", f"red flag, {FLAG_MEANS[f.type]}: {f.detail}", f.source_ids) for n, f in enumerate(red_flags)]
    claims += flag_claims
    if not claims:
        return answers, red_flags, [], []
    if backend:
        _read_pages(dict.fromkeys(i for _, _, ids in claims for i in ids), registry, backend)
    found = _verdicts(claims, registry, model, callbacks or [])
    skipped = [c for c in claims if _key(c[0]) not in found]
    if skipped:  # asked once more; a claim still unjudged is removed
        found.update(_verdicts(skipped, registry, model, callbacks or []))

    # What each claim becomes: itself, the part the pages support, or None when it goes.
    kept: dict[str, str | None] = {}
    for cid, text, _ in claims:
        item = found.get(_key(cid))
        part = "" if item is None or CHECKING_TALK.search(item.supported_part) else item.supported_part.strip()
        kept[cid] = None if item is None else text if item.supported else (part or None)

    checked = []
    for a in answers:
        cid = f"a:{a.question_id}"
        if a.score is None or cid not in kept:
            checked.append(a)
        elif kept[cid] is None:
            checked.append(a.model_copy(update={"score": None, "reason": "", "source_ids": []}))
        else:
            checked.append(a.model_copy(update={"reason": kept[cid]}))
    for cid, sent, _ in flag_claims:
        # The reviewer saw the flag with its type spelled out; what is kept is the detail alone.
        n = int(cid[2:])
        if kept[cid] == sent:
            kept[cid] = red_flags[n].detail
        elif kept[cid]:
            kept[cid] = kept[cid].split(": ", 1)[1] if kept[cid].startswith("red flag, ") else kept[cid]
    flags_by_id: dict[str, RedFlag] = {}
    for n, f in enumerate(red_flags):
        cid = f"f:{n}"
        if not kept[cid]:
            continue
        same = found.get(_key(cid))
        named = _key(same.same_as) if same and same.same_as else ""
        earlier = named if named.startswith("f:") or not named else f"f:{named}"
        if earlier in flags_by_id and earlier != cid:  # a repeat of a kept, earlier flag: one flag, both sources
            first = flags_by_id[earlier]
            flags_by_id[earlier] = first.model_copy(
                update={"source_ids": list(dict.fromkeys(first.source_ids + f.source_ids))}
            )
            continue
        flags_by_id[cid] = f.model_copy(update={"detail": kept[cid]})
    flags = list(flags_by_id.values())

    def why(cid):
        return found[_key(cid)].why if _key(cid) in found else "The reviewer gave no verdict."

    # Reported in the flag's own words, not as sent to the reviewer.
    claims = [(c, red_flags[int(c[2:])].detail if c.startswith("f:") else t, ids) for c, t, ids in claims]
    removed = [{"id": c, "claim": t, "sourceIds": ids, "why": why(c)} for c, t, ids in claims if kept[c] is None]
    trimmed = [
        {"id": c, "claim": t, "keptAs": kept[c], "why": why(c)}
        for c, t, _ in claims
        if kept[c] is not None and kept[c] != t
    ]
    return checked, flags, removed, trimmed


def review(answers, red_flags, registry, model, callbacks=None, backend=None):
    """The answers, the red flags and the claims that were removed, with why."""
    checked, flags, removed, _ = review_with_trims(answers, red_flags, registry, model, callbacks, backend)
    return checked, flags, removed
