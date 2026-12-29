"""What a run may spend, and how long one company may take."""
import math
import time

from equity_agent.agents.limits import RunTimedOut
from langchain_core.callbacks import BaseCallbackHandler, UsageMetadataCallbackHandler

from .activity import listeners

DEFAULT_MAX_INPUT_TOKENS = 15_000_000
COMPANY_SECONDS = 15 * 60


class CreditSpent(RunTimedOut):
    """A kind of time-out, so the team's TaskBudget lets it through instead of calling it one analyst's failure."""


def tokens(usage: UsageMetadataCallbackHandler) -> tuple[int, int]:
    counts = list(usage.usage_metadata.values())  # a copy: other companies add to it meanwhile
    return sum(u["input_tokens"] for u in counts), sum(u["output_tokens"] for u in counts)


class Budget:
    """Shared by every company of a run."""

    def __init__(self, max_input_tokens: int = DEFAULT_MAX_INPUT_TOKENS, spent: int = 0) -> None:
        self.max, self.spent, self.usage = max_input_tokens, spent, UsageMetadataCallbackHandler()

    def check(self) -> None:
        """Raises once the run's limit is reached."""
        if self.spent + tokens(self.usage)[0] >= self.max:
            raise CreditSpent("stopped to save credit: this run reached its limit")

    def callbacks(self, deadline: float = math.inf) -> list[BaseCallbackHandler]:
        """Pass these to every agent: they count what it uses, stop it in time and tell the run page what it does."""
        return [_Guard(self, deadline), self.usage, *listeners()]


class _Guard(BaseCallbackHandler):
    """Asks before every model call, whichever agent makes it: is there credit, and is there time?"""

    raise_error = True  # or the call would go ahead

    def __init__(self, budget: "Budget", deadline: float) -> None:
        self.budget, self.deadline = budget, deadline

    def on_chat_model_start(self, *args, **kwargs):
        self.budget.check()
        if time.monotonic() > self.deadline:
            raise RunTimedOut("this company took longer than its time limit")
