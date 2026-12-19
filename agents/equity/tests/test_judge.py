import pytest

from equity_agent.agents.compiler import Evidence
from equity_agent.agents.judge import rate
from equity_agent.agents.verifier import Verifier
from equity_agent.schemas.findings import FINDINGS
from scripted import ScriptedModel, calls, findings
from test_verifier import cite, claim, world  # noqa: F401

MARGIN = cite("p2", "p2", "Net Interest Margin")


def ratings(**given):
    return calls(("save_ratings", {t: given.get(t) for t in ("management", "products", "outlook")}))


def one(n, reason="Margin fell to 11.93%.", uses=("C1",)):
    return {"rating": n, "reason": reason, "uses": list(uses)}


@pytest.fixture
def judged(world):  # noqa: F811
    """judged(reply, reply…) → (the ratings, the model)"""
    def go(*replies):
        manifest, root, ledger = world
        kept = {"fundamentals": FINDINGS["fundamentals"](**findings("fundamentals", MARGIN, claims=[claim("Net interest margin fell to 11.93% in Q2 FY27.", MARGIN)]))}

        def play(messages, turn):
            reply = replies[turn] if turn < len(replies) else "done"
            return reply(messages, turn) if callable(reply) else reply
        model = ScriptedModel(scripts={"judge": lambda messages, turn: play(messages, turn)})
        return rate(Evidence(kept, Verifier(manifest, root, ledger)), model), model
    return go


def test_a_rating_carries_the_citations_of_its_evidence(judged):
    made, _ = judged(ratings(management=one(2)))
    assert made["management"].rating == 2 and made["management"].citations[0].section_id == "p2" and set(made) == {"management"}


def test_a_rating_without_evidence_is_dropped(judged):
    assert judged(ratings(products=one(5, "Everyone loves it.", ["C9"])), "done")[0] == {}


def test_a_rating_with_an_unsupported_figure_is_dropped_unless_corrected(judged):
    wrong, right = ratings(management=one(4, "Margin reached 14.2%.")), ratings(management=one(4))
    assert judged(wrong, "done")[0] == {}
    made, model = judged(wrong, right)
    assert made["management"].rating == 4 and "14.2%" in model.seen["judge"][1][-1].text


def test_a_judge_that_fails_gives_no_ratings(judged):
    def broken(messages, turn):
        raise RuntimeError("down")
    assert judged(broken)[0] == {}
