import json

import pytest

from sentiment_agent.contract import Answer, RedFlag, ResearchResult, Source, Usage, validate_result
from sentiment_agent.sources import SourceRegistry


def result(answers, red_flags=()):
    return ResearchResult(
        answers=answers,
        red_flags=list(red_flags),
        change_triggers=[],
        sources=[],
        model="fake:model",
        usage=Usage(),
    )


def registry():
    reg = SourceRegistry()
    reg.add("https://a.example/x", "A")
    return reg


def test_registry_reuses_id_for_same_url():
    reg = SourceRegistry()
    assert reg.add("https://a.example/x", "A") == "s1"
    assert reg.add("https://b.example/y", "B") == "s2"
    assert reg.add("https://a.example/x", "A again") == "s1"
    assert [s.id for s in reg.all()] == ["s1", "s2"]


@pytest.mark.parametrize("url", ["javascript:alert(1)", "ftp://x.example/f", "not a url", ""])
def test_registry_rejects_non_http_urls(url):
    with pytest.raises(ValueError):
        SourceRegistry().add(url, "bad")


def test_validate_drops_unknown_source_ids():
    out = validate_result(result([Answer(question_id="q", score=1, reason="r", source_ids=["s1", "s9"])]), registry())
    assert out.answers[0].source_ids == ["s1"]
    assert out.answers[0].score == 1


def test_answer_with_no_valid_source_becomes_unanswered():
    out = validate_result(result([Answer(question_id="q", score=2, reason="r", source_ids=["s9"])]), registry())
    assert out.answers[0].score is None
    assert out.answers[0].source_ids == []


def test_red_flag_without_valid_source_is_dropped():
    flags = [
        RedFlag(type="auditor", detail="resigned", source_ids=["s1"]),
        RedFlag(type="fraud_action", detail="made up", source_ids=["s7"]),
    ]
    out = validate_result(result([], flags), registry())
    assert [f.type for f in out.red_flags] == ["auditor"]


def test_validate_fills_sources_from_registry():
    out = validate_result(result([]), registry())
    assert out.sources == [Source(id="s1", url="https://a.example/x", title="A")]


def test_result_json_matches_typescript_field_names():
    out = result([Answer(question_id="q", score=1, reason="r", source_ids=["s1"])])
    data = json.loads(out.model_dump_json(by_alias=True))
    assert set(data) == {"answers", "redFlags", "changeTriggers", "sources", "model", "usage", "trace",
                         "profile", "questionPlan", "questions", "removedByReview", "trimmedByReview"}
    assert set(data["answers"][0]) == {"questionId", "score", "reason", "sourceIds"}
    assert set(data["usage"]) == {"inputTokens", "outputTokens", "searches"}


def test_score_outside_range_is_rejected():
    with pytest.raises(ValueError):
        Answer(question_id="q", score=3, reason="r", source_ids=[])
