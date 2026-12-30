"""One place that opens a model from its name in .env, from its maker or through OpenRouter.

    SENTIMENT_MODEL=anthropic:claude-haiku-5-5                 needs ANTHROPIC_API_KEY
    SENTIMENT_MODEL=openrouter:anthropic/claude-haiku-5.5      needs OPENROUTER_API_KEY

OpenRouter also speaks Anthropic's own format, so the same library is used and nothing else changes."""
import os

ROUTER = "openrouter:"
OPENROUTER = "https://openrouter.ai/api"
# The library does not know OpenRouter's names and would cut answers at 4,096 tokens. OpenRouter asks for credit for all of it.
MOST_OUT = 32_000


def own_name(name: str) -> str:
    """The name a Claude model has at Anthropic, for the settings that go by it."""
    maker = f"{ROUTER}anthropic/"
    return f"anthropic:{name.removeprefix(maker).replace('.', '-')}" if name.startswith(maker) else name


def open_model(name: str, **settings):
    if not name.startswith(ROUTER):
        from langchain.chat_models import init_chat_model

        return init_chat_model(name, **settings)
    from langchain_anthropic import ChatAnthropic

    if not (key := os.environ.get("OPENROUTER_API_KEY", "").strip()):
        raise RuntimeError("OPENROUTER_API_KEY is not set. Add it to .env, or use a model that does not start with openrouter:")
    model = name.removeprefix(ROUTER)
    # Only providers that do not keep what is sent; for Claude, Anthropic itself first, so that repeated text stays cached.
    provider = {"data_collection": "deny"} | ({"order": ["anthropic"]} if model.startswith("anthropic/") else {})
    # The key is given outright, or the library takes one from ANTHROPIC_... and sends it to OpenRouter.
    return ChatAnthropic(model=model, base_url=OPENROUTER, api_key=key, model_kwargs={"extra_body": {"provider": provider}}, **{"max_tokens": MOST_OUT} | settings)
