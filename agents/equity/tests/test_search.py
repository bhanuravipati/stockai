from equity_agent.ingestion.manifest import ManifestDoc, ManifestSection
from equity_agent.tools.search import search


def doc(title, *pages):
    """pages: (id, text, entity)"""
    sections = [ManifestSection(section_id=i, title="Page", file_path=f"/docs/other/{title}/{i}.md", page=1, unit=None, basis=None, entity=e) for i, _, e in pages]
    made = ManifestDoc.model_construct(title=title, period="FY26", sections=sections)
    return [(made, s, text) for s, (_, text, _) in zip(sections, pages)]


def found(query, pool):
    return [s.section_id for _, s, _ in search(query, pool)]


def test_one_long_document_leaves_room_for_the_others():
    report = doc("report", *((f"r{i}", "order book order book", None) for i in range(9)))
    deck = doc("deck", ("d1", "order book and many other words on the slide", None))
    got = found("order book", [*report, *deck])
    assert len(got) == 5 and "d1" in got


def test_one_document_alone_fills_every_place():
    assert len(found("order book", doc("report", *((f"r{i}", "order book", None) for i in range(9))))) == 5


def test_the_company_comes_before_its_subsidiaries():
    pool = doc("deck", ("sub", "bad loans bad loans ratio", "Alpha Homes Limited"), ("own", "bad loans ratio of the company this half", None))
    assert found("bad loans ratio", pool) == ["own", "sub"]
    assert found("Alpha Homes bad loans ratio", pool) == ["sub", "own"]
