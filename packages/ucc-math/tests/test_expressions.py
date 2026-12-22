"""Homework arithmetic and equations: exact answers, working that teaches, clear refusals."""
import pytest

from ucc_math.engine import evaluate


def run(op, key, text):
    return evaluate({"v": 1, "rev": "t", "knowns": {}, "steps": [{"id": "s", "op": op, "inputs": {}, "params": {key: text}}]})


def answer(op, key, text):
    out = run(op, key, text)
    assert out["ok"], out
    return out["answer"]["display"], out["steps"][0]["say"]


@pytest.mark.parametrize("expr, display", [
    ("3/4 + 2/3", "17/12 (1 5/12)"),
    ("1/6 + 1/3", "1/2"),
    ("2/3 × 3/4", "1/2"),
    ("3/4 ÷ 2/3", "9/8 (1 1/8)"),
    ("1 1/2 + 3/4", "9/4 (2 1/4)"),
    ("2 + 3 × 4", "14"),
    ("(2 + 3) x 4", "20"),
    ("2^3 - 1", "7"),
    ("2^-2", "0.25"),
    ("2^3^2", "512"),
    ("2^-2^2", "0.0625"),
    ("3 × -2^2", "-12"),
    ("15% of 80", "12"),
    ("0.1 + 0.2", "0.3"),
    ("-3 + 5", "2"),
    ("[4 + 2] ÷ 3", "2"),
])
def test_arithmetic(expr, display):
    assert answer("arithmetic", "expr", expr)[0] == display


def test_power_working_preserves_grouping_and_signs():
    display, say = answer("arithmetic", "expr", "(-2)^2")
    assert display == "4"
    assert "(−2) ^ 2 = 4" in say[0]
    out = run("arithmetic", "expr", "(2^3)^2")
    assert out["steps"][0]["math"] == ["(2 ^ 3) ^ 2 = 64"]
    _, say = answer("arithmetic", "expr", "-2^2")
    assert "−4" in say[-1]


def test_fraction_working_is_taught_the_school_way():
    _, say = answer("arithmetic", "expr", "3/4 + 2/3")
    assert "the same bottom is 12, so 9/12 + 8/12 = 17/12" in say[0]
    _, say = answer("arithmetic", "expr", "3/4 ÷ 2/3")
    assert "flip the second and multiply" in say[0]
    _, say = answer("arithmetic", "expr", "2 + 3 × 4")
    assert say[0].startswith("Brackets first") and "3 × 4 = 12" in say[1]


@pytest.mark.parametrize("eq, display", [
    ("3x + 5 = 20", "5"),
    ("x + -2^2 = 3", "7"),
    ("2(x - 3) = 10", "8"),
    ("x/4 + 1 = 3", "8"),
    ("5 - 2y = 11", "-3"),
    ("2/3 x = 4", "6"),
    ("0.5n + 1.25 = 3", "3.5"),
    ("4x - 7 = 2x + 9", "8"),
])
def test_solve_linear(eq, display):
    assert answer("solve_linear", "equation", eq)[0] == display


def test_equation_working_ends_with_a_check():
    _, say = answer("solve_linear", "equation", "4x - 7 = 2x + 9")
    assert say[-1] == "Check: with x = 8, the left side is 25 and the right side is 25. They balance."


@pytest.mark.parametrize("op, key, text, message", [
    ("arithmetic", "expr", "6 ÷ (1 - 1)", "You can't divide by 0."),
    ("arithmetic", "expr", "2 + y", "is a letter"),
    ("arithmetic", "expr", "2 ** ", "can't go there"),
    ("arithmetic", "expr", "2 +", "ends too soon"),
    ("arithmetic", "expr", "2^100", "Powers must be whole numbers up to 12"),
    ("arithmetic", "expr", "__import__('os')", "can't read"),
    ("solve_linear", "equation", "x*x = 4", "more than a straight-line equation"),
    ("solve_linear", "equation", "3x + 2 = 3x + 2", "Every number works"),
    ("solve_linear", "equation", "x + 1 = x + 2", "No number works"),
    ("solve_linear", "equation", "x + y = 3", "more than one letter"),
    ("solve_linear", "equation", "3 + 4", "needs one = sign"),
])
def test_refusals_say_why(op, key, text, message):
    out = run(op, key, text)
    assert not out["ok"] and message in out["error"], out


def test_long_text_is_refused():
    out = run("arithmetic", "expr", "1+" * 100 + "1")
    assert not out["ok"]


# ---- rates: miles per gallon, dollars an hour ----------------------------------------
def rate_run(knowns, steps):
    out = evaluate({"v": 1, "rev": "t", "knowns": knowns, "steps": steps})
    assert out["ok"], out
    return out


def test_road_trip_gas_with_rates():
    out = rate_run(
        {"one": {"value": "340", "unit": "miles"}, "trips": {"value": "2", "unit": "trips"},
         "mpg": {"value": "28", "unit": "mpg"}, "price": {"value": "3.89", "unit": "$ per gallon"}},
        [{"id": "miles", "op": "times", "inputs": {"count": "#trips", "each": "#one"}},
         {"id": "gal", "op": "share", "inputs": {"total": "#miles", "by": "#mpg"}},
         {"id": "cost", "op": "times", "inputs": {"count": "#gal", "each": "#price"}}],
    )
    shown = [s["result"]["display"] for s in out["steps"]]
    assert shown == ["680 mi", "24 2/7 (about 24.286) gal", "about $94.47"]
    assert out["steps"][1]["say"] == ["At 28 miles per gallon, 680 mi takes 24 2/7 (about 24.286) gal."]
    assert out["steps"][1]["picture"]["type"] == "ratio_table"


@pytest.mark.parametrize("knowns, op, inputs, display", [
    ({"a": {"value": "45", "unit": "$"}, "b": {"value": "12", "unit": "gallons"}}, "share", {"total": "#a", "by": "#b"}, "$3.75 per gallon"),
    ({"a": {"value": "3", "unit": "pizzas"}, "b": {"value": "8", "unit": "slices per pizza"}}, "times", {"count": "#a", "each": "#b"}, "24 slices"),
    ({"a": {"value": "6", "unit": "hours"}, "b": {"value": "18.50", "unit": "$ an hour"}}, "times", {"count": "#a", "each": "#b"}, "$111"),
    ({"a": {"value": "18.50", "unit": "$/h"}, "b": {"value": "6", "unit": "h"}}, "times", {"count": "#a", "each": "#b"}, "$111"),
    ({"a": {"value": "120", "unit": "miles"}, "b": {"value": "60", "unit": "mph"}}, "share", {"total": "#a", "by": "#b"}, "2 h"),
    ({"a": {"value": "100", "unit": "km"}, "b": {"value": "28", "unit": "mpg"}}, "share", {"total": "#a", "by": "#b"}, "about 2.219 gal"),
])
def test_rates(knowns, op, inputs, display):
    out = rate_run(knowns, [{"id": "s", "op": op, "inputs": inputs}])
    assert out["answer"]["display"] == display


def test_a_rate_refuses_the_wrong_kind_of_thing():
    out = evaluate({"v": 1, "rev": "t", "knowns": {"a": {"value": "100", "unit": "$"}, "b": {"value": "28", "unit": "mpg"}},
                    "steps": [{"id": "s", "op": "share", "inputs": {"total": "#a", "by": "#b"}}]})
    assert not out["ok"] and "can't divide $100" in out["error"]


def test_a_rate_counts_in_plurals_and_its_picture_says_how_much_it_grows():
    out = rate_run(
        {"around": {"value": "78", "unit": "ft"}, "panel": {"value": "6", "unit": "ft per panel"}},
        [{"id": "s", "op": "share", "inputs": {"total": "#around", "by": "#panel"}}],
    )
    assert out["answer"]["display"] == "13 panels"
    assert out["steps"][0]["say"] == ["At 6 ft per panel, 78 ft takes 13 panels."]
    assert out["steps"][0]["picture"]["factor"] == "13"


def test_missing_side_can_be_used_as_a_length_in_the_next_step():
    out = rate_run(
        {"floor": {"value": "12", "unit": "m²"}, "width": {"value": "300", "unit": "cm"}},
        [{"id": "length", "op": "share", "inputs": {"total": "#floor", "by": "#width"}},
         {"id": "check", "op": "rectangle_area", "inputs": {"length": "#length", "width": "#width"}}],
    )
    step = out["steps"][0]
    assert step["kind"] == "missing side"
    assert step["picture"]["type"] == "rectangle"
    assert step["result"]["display"] == "4 m"
    assert out["answer"]["display"] == "12 m²"
