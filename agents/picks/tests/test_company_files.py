"""Several companies and briefs run at once, so files must survive being saved at the same moment."""
import json
from concurrent.futures import ThreadPoolExecutor

from picks_agent.company import write_json


def test_many_threads_can_save_the_same_file(tmp_path):
    target = tmp_path / "spent.json"
    with ThreadPoolExecutor(16) as pool:
        list(pool.map(lambda n: write_json(target, {"n": n, "pad": "x" * 5000}), range(400)))
    assert json.loads(target.read_text(encoding="utf-8"))["pad"] == "x" * 5000
    assert [p.name for p in tmp_path.iterdir()] == ["spent.json"]
