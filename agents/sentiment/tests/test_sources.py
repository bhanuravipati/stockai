import sys
import threading

from sentiment_agent.sources import SourceRegistry


def test_parallel_specialists_never_share_a_source_id(monkeypatch):
    monkeypatch.setattr(sys, "getswitchinterval", sys.getswitchinterval)
    old = sys.getswitchinterval()
    sys.setswitchinterval(1e-6)
    try:
        for _ in range(20):
            registry = SourceRegistry()
            start = threading.Barrier(8)

            def add(worker):
                start.wait()
                for n in range(200):
                    registry.add(f"https://w{worker}.example/{n}", "t")

            threads = [threading.Thread(target=add, args=(w,)) for w in range(8)]
            [t.start() for t in threads]
            [t.join() for t in threads]
            ids = [s.id for s in registry.all()]
            assert len(ids) == 1600 and len(set(ids)) == 1600
    finally:
        sys.setswitchinterval(old)
