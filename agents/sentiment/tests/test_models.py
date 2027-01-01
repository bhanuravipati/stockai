"""What is really sent, seen by a stand-in server on this computer. No model is called."""
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from sentiment_agent import models

HAIKU = "openrouter:anthropic/claude-haiku-5.5"


@pytest.fixture
def server(monkeypatch):
    seen = []

    class Answer(BaseHTTPRequestHandler):
        def do_POST(self):
            seen.append((self.path, {k.lower(): v for k, v in self.headers.items()}, json.loads(self.rfile.read(int(self.headers["content-length"])))))
            body = json.dumps({"id": "m", "type": "message", "role": "assistant", "model": "anthropic/claude-haiku-5.5", "content": [{"type": "text", "text": "hello"}],
                               "stop_reason": "end_turn", "stop_sequence": None, "usage": {"input_tokens": 12, "output_tokens": 3}}).encode()
            self.send_response(200)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_):
            pass

    http = HTTPServer(("127.0.0.1", 0), Answer)
    threading.Thread(target=http.serve_forever, daemon=True).start()
    monkeypatch.setattr(models, "OPENROUTER", f"http://127.0.0.1:{http.server_port}/api")
    monkeypatch.setenv("OPENROUTER_API_KEY", "router-test")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "anthropic-test")
    monkeypatch.setenv("ANTHROPIC_AUTH_TOKEN", "anthropic-token-test")
    yield seen
    http.shutdown()


def test_openrouter_gets_its_own_key_and_never_anthropics(server):
    answer = models.open_model(HAIKU, max_retries=0).invoke("hi")
    path, headers, body = server[0]
    assert path == "/api/v1/messages" and body["model"] == "anthropic/claude-haiku-5.5"
    assert "router-test" in headers.get("authorization", "") + headers.get("x-api-key", "")  # the library has used either
    assert "anthropic-test" not in str(headers) and "anthropic-token-test" not in str(headers)
    assert "router-test" not in repr(models.open_model(HAIKU))
    assert answer.text == "hello" and answer.usage_metadata["input_tokens"] == 12


def test_it_asks_anthropic_first_and_only_those_who_keep_nothing(server):
    models.open_model(HAIKU, max_retries=0).invoke("hi")
    assert server[0][2]["provider"] == {"data_collection": "deny", "order": ["anthropic"]}


def test_answers_are_not_cut_short_and_effort_is_passed_on(server):
    models.open_model(HAIKU, max_retries=0, reasoning_effort="high").invoke("hi")
    assert server[0][2]["max_tokens"] == models.MOST_OUT and server[0][2]["output_config"] == {"effort": "high"}
    models.open_model(HAIKU, max_retries=0, max_tokens=500).invoke("hi")
    assert server[1][2]["max_tokens"] == 500


def test_another_makers_model_has_no_order(server):
    models.open_model("openrouter:maker/model", max_retries=0).invoke("hi")
    assert server[0][2]["provider"] == {"data_collection": "deny"}


def test_without_a_key_it_says_which_one(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    with pytest.raises(RuntimeError, match="OPENROUTER_API_KEY"):
        models.open_model(HAIKU)


def test_any_other_name_goes_the_way_it_did(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    model = models.open_model("anthropic:claude-haiku-5-5", max_retries=8)
    assert model.model == "claude-haiku-5-5" and "openrouter" not in str(model.anthropic_api_url)


@pytest.mark.parametrize("name, known", [
    (HAIKU, "anthropic:claude-haiku-5-5"), ("openrouter:maker/model-1.2", "openrouter:maker/model-1.2"), ("anthropic:claude-haiku-5-5", "anthropic:claude-haiku-5-5"),
])
def test_a_claude_model_is_known_by_its_own_name(name, known):
    assert models.own_name(name) == known
