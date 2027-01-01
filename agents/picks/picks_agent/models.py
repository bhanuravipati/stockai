"""One place that makes a model from its name in .env."""
from sentiment_agent.models import open_model, own_name

# These refuse a forced tool call. Said to be thinking, which they always are, the library asks without forcing.
NO_FORCED_TOOLS = ("anthropic:claude-sonnet-5-5", "anthropic:claude-sonnet-5-6")


# Its own default is medium. High costs about a cent more for each company.
THINK_HARD = ("anthropic:claude-haiku-5-5",)


def make_model(name: str):
    known = own_name(name)  # the same settings when it comes through OpenRouter
    # The library does not know the newest models and would cut their answers at 4,096 tokens.
    extra = {"thinking": {"type": "adaptive"}, "max_tokens": 20_000} if known.startswith(NO_FORCED_TOOLS) else {}
    if known.startswith(THINK_HARD):
        extra = {"reasoning_effort": "high"}
    return open_model(name, max_retries=8, **extra)
