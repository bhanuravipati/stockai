from picks_agent.models import make_model


def test_a_sonnet_that_refuses_forced_tools_thinks_instead_and_has_room_to_answer(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    model = make_model("anthropic:claude-sonnet-5-6")
    assert model.thinking == {"type": "adaptive"}  # the library then drops the forced tool choice
    assert model.max_tokens == 20_000


def test_haiku_is_told_to_think_hard_as_its_own_default_is_medium(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    model = make_model("anthropic:claude-haiku-5-5")
    assert model.reasoning_effort == "high" and model._get_request_payload([("user", "hi")])["output_config"] == {"effort": "high"}
