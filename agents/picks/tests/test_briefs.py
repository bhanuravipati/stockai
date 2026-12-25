from datetime import date

from scripted import ScriptedModel, calls

from picks_agent.briefs import get_brief

TODAY = date(2026, 12, 22)
FACTS = [
    {"text": "Rates were held.", "date": "2026-12-05", "direction": "helps", "affects": "lenders", "sourceIds": ["s1"]},
    {"text": "A claim no page says.", "date": None, "direction": "hurts", "affects": "exporters", "sourceIds": ["s1"]},
    {"text": "A claim with no real source.", "date": None, "direction": "mixed", "affects": "all", "sourceIds": ["s99"]},
]


class Backend:
    def search(self, query):
        return [{"url": "https://news.example/rbi", "title": "Policy", "snippet": "Rates were held."}]

    def fetch(self, url):
        return "Rates were held in December."


def model(facts=FACTS):
    def play(messages, turn):
        if "You compare" in messages[0].text or "Claims:" in messages[-1].text:
            return calls(("ReviewVerdicts", {"items": [{"id": "0", "supported": True}, {"id": "1", "supported": False}]}))
        if not any(m.type == "tool" for m in messages):
            return calls(("web_search", {"query": "india economy"}))
        return calls(("Brief", {"facts": facts}))

    return ScriptedModel(scripts={"orchestrator": play})


def test_only_facts_the_pages_support_and_that_cite_a_real_page_are_kept(tmp_path):
    brief = get_brief("economy", TODAY, model(), Backend(), tmp_path)
    assert [f["text"] for f in brief["facts"]] == ["Rates were held."]
    assert brief["sources"] == [{"id": "s1", "url": "https://news.example/rbi", "title": "Policy"}]
    assert (tmp_path / "economy.json").exists()


def test_a_saved_brief_is_reused_until_it_is_too_old(tmp_path):
    get_brief("economy", TODAY, model(), Backend(), tmp_path)
    broken = ScriptedModel(scripts={"orchestrator": lambda *_: 1 / 0})
    assert get_brief("economy", date(2026, 12, 24), broken, Backend(), tmp_path)["facts"]
    assert get_brief("economy", date(2026, 12, 25), broken, Backend(), tmp_path) is None

    get_brief("Credit Services", TODAY, model(), Backend(), tmp_path)
    assert get_brief("Credit Services", date(2026, 12, 28), broken, Backend(), tmp_path)["facts"]
    assert get_brief("Credit Services", date(2026, 12, 29), broken, Backend(), tmp_path) is None


def test_at_most_twelve_facts(tmp_path):
    many = [{**FACTS[0], "text": f"Fact {i}."} for i in range(20)]
    brief = get_brief("economy", TODAY, model(many), Backend(), tmp_path)
    assert len(brief["facts"]) <= 12


def test_the_economy_brief_is_the_same_topic_however_it_is_typed(tmp_path):
    get_brief("economy", TODAY, model(), Backend(), tmp_path)
    broken = ScriptedModel(scripts={"orchestrator": lambda *_: 1 / 0})
    assert get_brief(" Economy ", date(2026, 12, 26), broken, Backend(), tmp_path) is None


def test_a_brief_with_no_supported_fact_is_not_kept(tmp_path):
    assert get_brief("economy", TODAY, model([]), Backend(), tmp_path) is None
    assert not list(tmp_path.iterdir())
