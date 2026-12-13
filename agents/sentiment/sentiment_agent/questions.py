"""Which questions a run asks. Pure code: the model proposes, this decides."""
import re

from .contract import Proposal, Question, QuestionPlan, Rejected

PROPOSABLE = ("macro", "edge", "execution")
MAX_PER_PILLAR = 2
DUPLICATE_OVERLAP = 0.6


def _words(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def _same_question(a: str, b: str) -> bool:
    one, two = _words(a), _words(b)
    return bool(one | two) and len(one & two) / len(one | two) >= DUPLICATE_OVERLAP


def resolve(plan: QuestionPlan, catalog: dict) -> list[Question]:
    """Core questions, less what the packs and marks remove, plus pack and added ones."""
    packs = [catalog["packs"][name] for name in plan.packs]
    removed = {i for p in packs for i in p["switchesOff"]} | {n.question_id for n in plan.not_applicable}
    questions = [Question.model_validate(q) for q in catalog["core"] if q["id"] not in removed]
    questions += [Question.model_validate(q) for p in packs for q in p["adds"]]
    return questions + plan.added


def gate(proposal: Proposal, packs: list[str], catalog: dict) -> QuestionPlan:
    """Accept what passes the rules; record the rest with a reason."""
    plan = QuestionPlan(packs=packs)
    core = {q["id"]: q["pillar"] for q in catalog["core"]}

    marked = {pillar: 0 for pillar in PROPOSABLE}
    for mark in proposal.not_applicable:
        pillar = core.get(mark.question_id)
        if pillar not in marked:
            problem = "Only a researched core question can be marked not applicable."
        elif not mark.reason.strip():
            problem = "No reason was given."
        elif any(n.question_id == mark.question_id for n in plan.not_applicable):
            problem = "Already marked."
        elif marked[pillar] >= MAX_PER_PILLAR:
            problem = f"At most {MAX_PER_PILLAR} marks per pillar."
        else:
            marked[pillar] += 1
            plan.not_applicable.append(mark)
            continue
        plan.rejected.append(Rejected(what=mark.question_id, reason=problem))

    added = {pillar: 0 for pillar in PROPOSABLE}
    for new in proposal.add:
        text = new.text.strip()
        if new.pillar not in added:
            problem = "Questions can only be added to the researched pillars."
        elif not text or not new.public_source.strip() or not new.plus_two_means.strip():
            problem = "It needs a public source and a meaning for +2."
        elif any(_same_question(text, q.text) for q in resolve(plan, catalog)):
            problem = "It repeats a question already asked."
        elif added[new.pillar] >= MAX_PER_PILLAR:
            problem = f"At most {MAX_PER_PILLAR} additions per pillar."
        else:
            added[new.pillar] += 1
            plan.added.append(Question(id=f"added_{new.pillar}_{added[new.pillar]}", pillar=new.pillar, text=text))
            continue
        plan.rejected.append(Rejected(what=new.text, reason=problem))
    return plan


def researched(questions: list[Question], catalog: dict) -> dict[str, list[Question]]:
    """The questions each specialist gets. Questions answered from figures (byCode) go to no one."""
    from_packs = {q["id"] for p in catalog["packs"].values() for q in p["adds"]}
    by_code = set(catalog.get("byCode", []))
    mine = [q for q in questions if q.id not in by_code]
    groups = {pillar: [q for q in mine if q.pillar == pillar] for pillar in PROPOSABLE}
    groups["valuation"] = [q for q in mine if q.pillar == "valuation"]
    groups["financials"] = [q for q in mine if q.pillar == "reality" and q.id in from_packs]
    return {name: mine for name, mine in groups.items() if mine}
