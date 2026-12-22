import json
from fractions import Fraction
from pathlib import Path

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from ucc_math import evaluate, evaluate_text, run
from ucc_math.numbers import friendly, parse_number

GOLDEN = json.loads((Path(__file__).parent / "fixtures" / "golden.json").read_text())


@pytest.mark.parametrize("case", GOLDEN, ids=[c["name"] for c in GOLDEN])
def test_golden(case):
    out = evaluate(case["request"])
    assert out["ok"], out
    for key, want in case["answer"].items():
        assert out["answer"][key] == want
    assert out["shape"] == case["shape"]
    if "math" in case:
        assert out["steps"][-1]["math"] == case["math"]
    for step in out["steps"]:
        assert step["say"], "every step explains itself in words"


def test_percent_change_divides_by_original_and_records_roles():
    out = evaluate(GOLDEN[1]["request"])
    roles = {i["role"]: i["ref"] for i in out["steps"][0]["inputs"]}
    assert roles == {"original": "before", "new": "after"}
    assert out["answer"]["value"] != "20"


def test_json_numbers_are_read_exactly_from_their_text():
    out = evaluate_text('{"v": 1, "knowns": {"a": {"value": 0.1, "unit": "g"}, "b": {"value": 0.2, "unit": "g"}}, "steps": [{"op": "add", "inputs": {"parts": ["#a", "#b"]}}]}')
    assert out["answer"]["value"] == "0.3"


def test_rev_is_echoed():
    assert evaluate(GOLDEN[0]["request"])["rev"] == "r1"


@pytest.mark.parametrize(
    "request_text, fragment",
    [
        ("not json", "valid JSON"),
        ('{"v": 2, "steps": []}', "version"),
        ('{"v": 1, "steps": [{"op": "eval", "inputs": {}}]}', "isn't an operation"),
        ('{"v": 1, "steps": [{"op": "scale", "inputs": {"amount": "#x"}}]}', "missing"),
        ('{"v": 1, "knowns": {"a": {"value": true, "unit": "g"}}, "steps": [{"op": "add", "inputs": {"parts": ["#a"]}}]}', "not true/false"),
        ('{"v": 1, "knowns": {"a": {"value": "NaN", "unit": "g"}}, "steps": [{"op": "add", "inputs": {"parts": ["#a"]}}]}', "isn't a number"),
        ('{"v": 1, "knowns": {"a": {"value": "1", "unit": "g"}, "b": {"value": "1", "unit": "m"}}, "steps": [{"op": "add", "inputs": {"parts": ["#a", "#b"]}}]}', "can't be compared"),
        ('{"v": 1, "knowns": {"a": {"value": "0", "unit": "people"}, "b": {"value": "5", "unit": "people"}}, "steps": [{"op": "percent_change", "inputs": {"original": "#a", "new": "#b"}}]}', "from 0"),
    ],
)
def test_bad_requests_fail_with_a_reason(request_text, fragment):
    out = evaluate_text(request_text)
    assert out["ok"] is False
    assert fragment in out["error"]


def test_oversized_request_rejected():
    out = evaluate_text("{" + " " * 5000 + "}")
    assert not out["ok"] and "larger than" in out["error"]


def test_run_returns_json_text_and_never_raises():
    assert json.loads(run("{{{"))["ok"] is False
    assert json.loads(run(json.dumps(GOLDEN[0]["request"])))["ok"] is True


def test_numbers_are_exact():
    assert parse_number("1 1/2") == Fraction(3, 2)
    assert parse_number("0.1") + parse_number("0.2") == parse_number("0.3")
    assert friendly(Fraction(1, 3)) == "1/3 (about 0.333)"
    assert friendly(Fraction(12000)) == "12,000"


_amounts = st.fractions(min_value=Fraction(1, 100), max_value=10_000, max_denominator=100)
_counts = st.integers(min_value=1, max_value=500)


def _text(f: Fraction) -> str:
    return f"{f.numerator}/{f.denominator}"


@settings(max_examples=200)
@given(_amounts, _counts, _counts)
def test_scale_is_deterministic_and_exact(amount, frm, to):
    req = {"v": 1, "knowns": {"a": {"value": _text(amount), "unit": "g"},
                               "f": {"value": str(frm), "unit": "servings"},
                               "t": {"value": str(to), "unit": "servings"}},
           "steps": [{"op": "scale", "inputs": {"amount": "#a", "from_count": "#f", "to_count": "#t"}}]}
    first, second = evaluate(req), evaluate(req)
    assert first == second
    assert Fraction(first["answer"]["value"]) == amount * to / frm


@settings(max_examples=200)
@given(st.integers(min_value=1, max_value=10**6), st.integers(min_value=0, max_value=10**6))
def test_percent_change_matches_definition(before, after):
    req = {"v": 1, "knowns": {"b": {"value": str(before)}, "a": {"value": str(after)}},
           "steps": [{"op": "percent_change", "inputs": {"original": "#b", "new": "#a"}}]}
    out = evaluate(req)
    assert Fraction(out["answer"]["value"]) == Fraction(after - before, before) * 100


@pytest.mark.parametrize("plural, one", [("boxes", "box"), ("cans", "can"), ("berries", "berry"), ("glass", "glass"), ("friends", "friend"), ("dishes", "dish")])
def test_singular_nouns_in_sentences(plural, one):
    from ucc_math.operations import singular
    assert singular(plural) == one


FLOOR = {
    "v": 1,
    "rev": "f:3",
    "knowns": {
        "len": {"value": "4", "unit": "m", "label": "Length"},
        "wid": {"value": "3", "unit": "m", "label": "Width"},
        "box": {"value": "", "unit": "m^2", "label": "One box covers"},
    },
    "steps": [
        {"id": "area", "op": "rectangle_area", "label": "Floor area", "inputs": {"length": "#len", "width": "#wid"}},
        {"id": "answer", "op": "round_up_packs", "label": "Boxes to buy", "inputs": {"need": "#area", "per_pack": "#box"}, "params": {"pack": "boxes"}},
    ],
}


def test_a_blank_holds_up_only_the_steps_that_need_it():
    out = evaluate(FLOOR)
    assert out["ok"] is False and out["partial"] is True and out["rev"] == "f:3"
    assert [s["id"] for s in out["steps"]] == ["area"]
    assert out["steps"][0]["result"]["display"] == "12 m²"
    assert out["waiting"] == [{"id": "answer", "op": "round_up_packs", "label": "Boxes to buy", "needs": ["box"]}]
    assert out["needs"] == [{"id": "box", "label": "One box covers", "problem": None}]
    assert out["error"] == "Still needed: One box covers."
    assert "answer" not in out


def test_steps_after_a_waiting_one_are_still_worked_out():
    req = {
        "v": 1,
        "knowns": {
            "a": {"value": "", "unit": "m"}, "b": {"value": "2", "unit": "m"},
            "c": {"value": "3", "unit": "m"}, "d": {"value": "", "unit": "m"},
        },
        "steps": [
            {"id": "big", "op": "rectangle_area", "inputs": {"length": "#a", "width": "#b"}},
            {"id": "small", "op": "rectangle_area", "inputs": {"length": "#b", "width": "#c"}},
            {"id": "floor", "op": "add", "inputs": {"parts": ["#big", "#small", "#d"]}},
        ],
    }
    out = evaluate(req)
    assert [s["id"] for s in out["steps"]] == ["small"]
    assert [(w["id"], w["needs"]) for w in out["waiting"]] == [("big", ["a"]), ("floor", ["a", "d"])]
    assert out["error"] == "Still needed: a, d."


def test_a_number_that_cant_be_read_yet_says_why():
    req = json.loads(json.dumps(FLOOR))
    req["knowns"]["box"]["value"] = "1/"
    out = evaluate(req)
    assert out["partial"] and out["needs"][0]["problem"]
    assert out["error"].startswith("One box covers: ")


def test_a_blank_nobody_uses_changes_nothing():
    req = json.loads(json.dumps(FLOOR))
    req["steps"] = req["steps"][:1]
    out = evaluate(req)
    assert out["ok"] is True and out["answer"]["display"] == "12 m²"


def test_nothing_worked_out_when_the_only_step_waits():
    req = json.loads(json.dumps(FLOOR))
    req["knowns"]["len"]["value"] = " "
    req["steps"] = req["steps"][:1]
    out = evaluate(req)
    assert out["steps"] == [] and out["waiting"][0]["needs"] == ["len"]
