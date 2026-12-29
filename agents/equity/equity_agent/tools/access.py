"""Which folders under /docs each agent may read. Tools, searches and file permissions all follow this one table."""

ALL_FOLDERS = (
    "statements", "ratios", "peers", "ownership", "history", "presentations", "annual_reports",
    "management", "transcripts", "news", "macro", "other",
)
FOLDERS: dict[str, tuple[str, ...]] = {
    # The orchestrator opens no document; its metadata tools read the profile and peer tables for it.
    "orchestrator": ALL_FOLDERS,
    "fundamental-analyst": ("statements", "ratios", "peers", "ownership", "history", "presentations", "annual_reports", "other"),
    "macro-analyst": ("macro", "news", "management"),
    "industry-analyst": ("annual_reports", "presentations", "management", "transcripts", "news", "peers", "other"),
    "transcript-analyst": ("transcripts", "presentations", "management", "news", "other"),
}


def folder_of(file_path: str) -> str:
    return file_path.removeprefix("/docs/").split("/", 1)[0]
