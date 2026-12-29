"""What happens when a research agent has used its searches."""
from langchain.agents.middleware import AgentMiddleware
from langchain_core.messages import HumanMessage, ToolMessage

WEB_TOOLS = ("web_search", "fetch_page")
DATA_LIMIT_TEXT = "Data tool limit reached"
# Refusals a model may ignore before it is asked for its report; small models repeat their calls.
DATA_REFUSALS_ALLOWED = 1


class ReportWhenSpent(AgentMiddleware):
    """Once the budget is used, asks for the report in a fresh conversation.

    A "stop searching" message is not enough, and neither is removing the tools: small
    models copy the earlier calls in their history. So the history is replaced by the
    task and the pages collected.
    """

    def __init__(self, log: list, limit: int, report_name: str = "PillarFindings") -> None:
        super().__init__()
        self.log, self.limit, self.report_name = log, limit, report_name

    def wrap_model_call(self, request, handler):
        # Data-tool calls have their own budget, enforced by the tools themselves.
        refused = sum(isinstance(m, ToolMessage) and m.text.startswith(DATA_LIMIT_TEXT) for m in request.messages)
        if sum(c["tool"] in WEB_TOOLS for c in self.log) < self.limit and refused <= DATA_REFUSALS_ALLOWED:
            return handler(request)
        return handler(request.override(tools=[], messages=[HumanMessage(self._brief(request.messages))]))

    def _brief(self, messages) -> str:
        task = next((m.text for m in messages if isinstance(m, HumanMessage)), "")
        results = [m.text for m in messages if isinstance(m, ToolMessage)]
        pages = [t for t in results if "<untrusted-web-page" in t]
        rejected = [t for t in results if t.startswith("Error:") and self.report_name in t]
        parts = [task, "Your searches are used up. These are the pages you collected. File your report now.", *pages]
        if rejected:
            parts.append(f"Your last report was rejected, so correct it. {rejected[-1]}")
        return "\n\n".join(parts)
