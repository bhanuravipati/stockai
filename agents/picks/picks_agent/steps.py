"""The six real steps for one company, each picking up from what the last one saved."""
import json
import threading
import time
from datetime import date
from pathlib import Path

from langchain_core.callbacks import UsageMetadataCallbackHandler
from sentiment_agent.contract import Answer, RedFlag
from sentiment_agent.health import _numbers
from sentiment_agent.review import review_with_trims
from sentiment_agent.sources import SourceRegistry

from . import consistent, further, guards
from .agree import agree
from .budget import COMPANY_SECONDS, Budget, tokens
from .cash import cash_answer, says_little
from .challenge import challenge
from .company import Context, Step, write_json
from .documents import REQUIRED, WANTED, find
from .team import research
from .value import explain_value
from .write import write_story

__all__ = ["Budget", "Research"]


def page_kinds(context: Context) -> dict[str, str]:
    return json.loads((context.folder / "documents" / "pages.json").read_text(encoding="utf-8"))


class Research:
    """`model` does the reading; `lead_model` plans, challenges, checks and writes; `reader_model` answers questions from the documents."""

    def __init__(self, model, lead_model, web, budget: Budget, cache: Path, user_docs: Path, uploads: Path, seconds: float = COMPANY_SECONDS, reader_model=None) -> None:
        self.reader_model = reader_model or model
        self.model, self.lead_model, self.web, self.budget = model, lead_model, web, budget
        self.cache, self.user_docs, self.uploads, self.seconds = cache, user_docs, uploads, seconds
        self._deadlines: dict[Path, float] = {}
        self._lock = threading.Lock()

    def steps(self) -> dict[str, Step]:
        return {
            "documents": self.documents, "team": self._paid(self.team), "challenge": self._paid(self.challenge),
            "check": self._paid(self.check), "write": self._paid(self.write), "value": self.value,
        }

    def _deadline(self, context: Context) -> float:
        """The clock starts with the first AI step: reading long reports is slow but costs nothing."""
        with self._lock:
            return self._deadlines.setdefault(context.folder, time.monotonic() + self.seconds)

    def _paid(self, step):
        def run(context: Context) -> dict:
            self.budget.check()
            usage = UsageMetadataCallbackHandler()
            registry = SourceRegistry.load(json.loads((context.folder / "sources.json").read_text(encoding="utf-8")))
            result = step(context, registry, [usage, *self.budget.callbacks(self._deadline(context))])
            # Saved before the step's own file, so a finished step never cites a page the table lacks.
            write_json(context.folder / "sources.json", registry.dump())
            spent, written = tokens(usage)
            return {
                **result, "usageByModel": usage.usage_metadata, "usage": {"inputTokens": spent, "outputTokens": written, "searches": result.pop("searches", 0)},
                "model": next(iter(usage.usage_metadata), None) or getattr(self.model, "model", None) or "unknown",
            }

        return run

    def documents(self, context: Context) -> dict:
        registry = SourceRegistry()
        company = context.company
        report = find(
            company.symbol, company.name, date.fromisoformat(context.run.today), context.folder / "documents",
            self.cache / "documents", self.user_docs, registry, uploads=self.uploads,
        )
        write_json(context.folder / "sources.json", registry.dump())
        if REQUIRED in report["missing"]:  # before any AI step, so nothing is spent
            refused = next((d["reason"] for d in report["documents"] if d["kind"] == REQUIRED), None)
            raise ValueError(f"its annual report cannot be used. {refused}" if refused else "no annual report was added. Add it on the Ready to Buy page, then try again.")
        gaps = [f"No {WANTED[kind][1]} was added." for kind in report["missing"] if kind not in ("other_document", "results_file")]
        return {"documents": report["documents"], "gaps": gaps}

    def team(self, context: Context, registry: SourceRegistry, callbacks: list) -> dict:
        kinds = page_kinds(context)
        briefs = [json.loads(Path(p).read_text(encoding="utf-8")) for p in context.briefs]
        wanted = [b for b in briefs if b["facts"] and b["topic"] in ("economy", context.company.industry)]
        about = context.company
        years = [y.model_dump() for y in about.cash_years]
        cash = cash_answer(
            years, about.name, f"{about.symbol}.{'BO' if about.exchange == 'BSE' else 'NS'}",
            says_little(about.sector, about.industry, years), registry,
        ) if any(q.id == "cash_backed" for q in context.run.questions) else None
        by_code = {cash.question_id: cash.model_dump(by_alias=True)} if cash else {}
        found = research(
            context.company, [q for q in context.run.questions if q.id not in by_code], context.run.today, context.run.instructions, context.saved("documents")["documents"],
            kinds, wanted, registry, self.model, self.lead_model, self.web, callbacks, self.reader_model,
        )
        answers = {a["questionId"]: a for a in found["answers"]} | by_code
        found |= {"answers": [answers[q.id] for q in context.run.questions if q.id in answers], "byCode": list(by_code)}
        have = {b["topic"] for b in wanted}
        if "economy" not in have:
            found["gaps"].append("No background brief on the economy was available.")
        if context.company.industry and context.company.industry not in have:
            found["gaps"].append("No background brief on the industry was available.")
        return found

    def challenge(self, context: Context, registry: SourceRegistry, callbacks: list) -> dict:
        return challenge(
            context.company, context.run.questions, context.run.today, context.saved("team"), registry, self.lead_model, self.web,
            callbacks, page_kinds(context),
        )

    def check(self, context: Context, registry: SourceRegistry, callbacks: list) -> dict:
        """Each claim is read against its pages. What this returns replaces what the earlier steps claimed."""
        team, objections = context.saved("team"), context.saved("challenge")["objections"]
        by_code = {a["questionId"]: a for a in team["answers"] if a["questionId"] in team.get("byCode", [])}  # arithmetic: nothing to check or reword
        answers, aside = [], {}
        for a in map(Answer.model_validate, (a for a in team["answers"] if a["questionId"] not in by_code)):
            facts, aside[a.question_id] = guards.set_aside(a.reason) if a.score is not None else (a.reason, "")
            answers.append(a.model_copy(update={"reason": facts}))
        answers += [Answer(question_id=o["id"], score=0, reason=o["text"], source_ids=o["sourceIds"]) for o in objections]
        flags = [RedFlag.model_validate(f) for f in team["redFlags"]]
        checked, flags, removed, shortened = review_with_trims(answers, flags, registry, self.lead_model, callbacks, self.web)
        by_id = {a.question_id: a for a in checked} | {q: Answer.model_validate(a) for q, a in by_code.items()}
        saved, removed, trimmed = self._proven_parts(answers, removed, registry, callbacks) if removed else ({}, removed, [])
        by_id |= saved
        judge = lambda claims: review_with_trims(claims, [], registry, self.lead_model, callbacks, self.web)[0]  # noqa: E731
        again, returned = further.look([a for a in answers if not a.question_id.startswith("objection_")], by_id, registry, judge)
        by_id |= again
        removed = [r for r in removed if r["id"].removeprefix("a:") not in again]
        proven = {n for r in returned for n in _numbers(r["claim"])}
        by_id |= {q: a.model_copy(update={"reason": f"{a.reason.rstrip()} {aside[q]}"}) for q, a in by_id.items() if aside.get(q) and a.score is not None}
        # The checker can pass in an objection the very fact it has just refused in an answer.
        refused = [(set(r["sourceIds"]), _numbers(r["claim"]) - proven) for r in [*removed, *trimmed] if not r["id"].startswith("a:objection_")]
        repeats = {o["id"] for o in objections if any(set(o["sourceIds"]) & pages and _numbers(o["text"]) & figures for pages, figures in refused)}
        kept = [o for o in objections if by_id[o["id"]].score is not None and o["id"] not in repeats]
        # Last, when every page is in: what a court has done since. Code reads it off the pages, so it needs no checker.
        since = lambda text, ids: guards.with_status(text, ids, registry, context.company.name)  # noqa: E731
        about, kinds = context.company, page_kinds(context)
        final = []
        for a in guards.finish([by_id[a["questionId"]] for a in team["answers"]], registry, about.name, about.industry, kinds, context.run.today):
            text, ids = since(a.reason, a.source_ids) if a.score is not None else (a.reason, a.source_ids)
            final.append(a.model_copy(update={"reason": text, "source_ids": ids}).model_dump(by_alias=True))
        objections = []
        market = guards.said_of_all([a["reason"] for a in final])
        for o in kept:
            text, ids = since(guards.say_whose(by_id[o["id"]].reason, market), o["sourceIds"])
            most = 3
            if guards.CANCELLED in text:
                most = 2
            elif guards.only_lending(text, ids, registry, about.industry):
                text, most = f"{text.rstrip()} {guards.LENDING_IS_NORMAL}", 1
            objections.append({**o, "text": text, "sourceIds": ids, "severity": min(o["severity"], most)})
        red_flags = []
        for f in flags:
            stage = guards.stage_of(f.detail) if f.type == "fraud_action" else "found"
            text, ids = since(f.detail, f.source_ids)
            if stage == "alleged" and guards.CANCELLED in text:
                continue
            red_flags.append({"type": f.type, "detail": text, "sourceIds": ids, "stage": stage})
        final, uncompared = agree(consistent.denied(final), objections, about.name, self.lead_model, callbacks)
        final = [by_code.get(a["questionId"], a) for a in final]
        return {
            "answers": final,
            "objections": objections,
            "redFlags": red_flags,
            "removedByReview": len(removed),
            "removed": removed,
            "trimmed": trimmed,
            "shortened": shortened,  # cut down by the checker to what the pages say
            "returned": returned,  # cut, then proven on another page
            "gaps": ["A point against the company was taken out, because a fact in it could not be confirmed."] * bool(repeats) + uncompared,
        }

    def _proven_parts(self, answers: list[Answer], removed: list[dict], registry: SourceRegistry, callbacks: list) -> tuple[dict[str, Answer], list[dict], list[dict]]:
        """The checker is told to keep the proven part of an answer, and Haiku sometimes refuses the whole. So the parts are checked
        alone, once. An answer stays when its first part, the main fact, is proven; half an answer never carries a full mark.
        When only the main fact fails, the rest stays if it is at least half, has a figure and still answers the question, but it speaks neither for nor against."""
        whole = {a.question_id: a for a in answers}
        split = {}
        for r in removed:
            q = r["id"].removeprefix("a:")
            if r["id"].startswith("a:") and q != "crowd_mood" and not q.startswith("objection_") and len(pieces := guards.parts(whole[q].reason)) > 1:
                split[q] = pieces
        if not split:
            return {}, removed, []
        asked = [Answer(question_id=f"{q}_part{n}", score=0, reason=p, source_ids=whole[q].source_ids) for q, pieces in split.items() for n, p in enumerate(pieces)]
        checked = {a.question_id: a for a in review_with_trims(asked, [], registry, self.lead_model, callbacks, self.web)[0]}
        saved, trimmed = {}, []
        for q, pieces in split.items():
            each = [checked[f"{q}_part{n}"] for n in range(len(pieces))]
            held = [a for a in each if a.score is not None]
            main = each[0].score is not None
            if not main and (2 * len(held) < len(each) or not any(_numbers(a.reason) for a in held)):
                continue
            proven = " ".join(a.reason.rstrip(" .;") + "." for a in held)
            if guards.off_subject(q, proven):
                continue
            saved[q] = whole[q].model_copy(update={"score": max(-1, min(1, whole[q].score)) if main else 0, "reason": proven})
            dropped = " ".join(p for p, a in zip(pieces, each) if a.score is None)
            trimmed.append({"id": f"a:{q}", "claim": dropped, "keptAs": proven, "sourceIds": whole[q].source_ids})
        return saved, [r for r in removed if r["id"].removeprefix("a:") not in saved], trimmed

    def write(self, context: Context, registry: SourceRegistry, callbacks: list) -> dict:
        return write_story(context.company, context.run.today, context.saved("check"), self.lead_model, callbacks)

    def value(self, context: Context) -> dict:
        """An extra: the research is paid for by now, so no trouble here may cost the company its report."""
        def explained(context: Context, registry: SourceRegistry, callbacks: list) -> dict:
            try:
                return explain_value(context.company, context.run.today, context.saved("check"), self.lead_model, callbacks)
            except Exception as error:  # noqa: BLE001
                return {"valuationNote": None, "error": str(error)[:300]}

        try:
            return self._paid(explained)(context)
        except Exception:  # noqa: BLE001 — no credit left, or a file was locked
            return {"valuationNote": None}
