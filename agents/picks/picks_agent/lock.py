"""One process per run. The operating system drops the lock when the process dies, so none is ever left behind."""
import os
from contextlib import contextmanager
from pathlib import Path


@contextmanager
def run_lock(folder: Path):
    folder.mkdir(parents=True, exist_ok=True)
    handle = open(folder / "lock", "a+")  # noqa: SIM115 — closed below
    try:
        handle.seek(0)
        try:
            if os.name == "nt":
                import msvcrt

                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            raise RuntimeError(f"Run {folder.name} is already being worked on.") from None
        yield
    finally:
        handle.close()
