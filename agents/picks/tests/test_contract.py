from pathlib import Path

import pytest
from conftest import company, run_data
from pydantic import ValidationError

from picks_agent.contract import CompanyOutput, RunInput

SAMPLE = Path(__file__).parent / "fixtures" / "company-output.json"


def test_the_shared_sample_is_accepted_and_keeps_its_wire_names():
    output = CompanyOutput.model_validate_json(SAMPLE.read_text(encoding="utf-8"))
    wire = output.model_dump(by_alias=True)
    assert wire["redFlags"][0]["type"] == "promoter_pledge"
    assert wire["story"]["whyItCouldWork"] is None
    assert wire["sources"][1]["url"] is None


@pytest.mark.parametrize("symbol", ["..", "A/B", "", "abc", "A" * 31, "A..B"])
def test_a_symbol_that_is_not_a_safe_folder_name_is_refused(symbol):
    with pytest.raises(ValidationError):
        RunInput.model_validate({**run_data(), "companies": [company(symbol)]})


@pytest.mark.parametrize("change", [
    {"runId": "../x"}, {"previousRunId": ".."}, {"companies": []},
    {"companies": [company(f"S{i}") for i in range(11)]}, {"instructions": "x" * 501},
    {"companies": [company("ABC"), company("ABC")]},
])
def test_a_bad_run_is_refused(change):
    with pytest.raises(ValidationError):
        RunInput.model_validate({**run_data(), **change})


def test_symbols_with_and_and_dot_are_fine():
    RunInput.model_validate(run_data(("M&M", "X.BO")))
