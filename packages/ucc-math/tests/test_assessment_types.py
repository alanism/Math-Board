"""Every kind of question on the UCC math assessments that a calculation can answer, so coverage
can't quietly slip. The examples are made up; see "about" in the fixture."""
import json
from collections import Counter
from pathlib import Path

import pytest

from ucc_math.engine import evaluate

DATA = json.loads((Path(__file__).parent / "fixtures" / "assessment_types.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("row", DATA["types"], ids=lambda r: f"{r['test']}-{r['standard']}-{r['steps'][-1]['op']}")
def test_question_type(row):
    out = evaluate({"v": 1, "steps": row["steps"]})
    assert out["ok"], out
    want = row["expect"]
    if "value" in want:
        assert out["answer"]["value"] == want["value"]
    if "display" in want:
        assert out["answer"]["display"].split(" (about")[0] == want["display"]
    if "says" in want:
        assert want["says"] in " ".join(out["steps"][-1]["say"])


def test_counts_match_the_note():
    levels = Counter(r["level"] for r in DATA["types"])
    assert levels == {k: DATA["counts"][k] for k in ("taught", "number_only")}
