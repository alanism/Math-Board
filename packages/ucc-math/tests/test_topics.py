"""The homework topics: what they refuse, what they say, and the places they could go wrong."""
import pytest

from ucc_math.engine import evaluate
from ucc_math.operations import OPERATIONS


def q(text):
    value, _, unit = text.partition(" ")
    return {"value": value, "unit": unit}


def run(op, params=None, **inputs):
    inputs = {k: [q(x) for x in v] if isinstance(v, list) else q(v) for k, v in inputs.items()}
    return evaluate({"v": 1, "steps": [{"id": "s", "op": op, "inputs": inputs, "params": params or {}}]})


def shown(op, params=None, **inputs):
    out = run(op, params, **inputs)
    assert out["ok"], out
    return out["answer"]["display"]


def refusal(op, params=None, **inputs):
    out = run(op, params, **inputs)
    assert not out["ok"], out
    return out["error"]


@pytest.mark.parametrize("expr, display", [
    ("√9/16", "0.1875"),  # the root covers only the 9
    ("√(9/16)", "0.75"),
    ("3/4^2", "0.1875"),  # the power covers only the 4
    ("(3/4)^2", "9/16"),
    ("10⁻⁴", "0.0001"),
    ("√6 − √6", "0"),
    ("1/√2", "√2/2 (about 0.707)"),
    ("(1 + √2)^2", "3 + 2√2 (about 5.828)"),
    ("7^(1/2) × 7^(3/2)", "49"),
    ("27^(-2/3)", "1/9 (about 0.111)"),
    ("∛16", "2∛2 (about 2.52)"),
])
def test_roots_and_powers(expr, display):
    assert shown("arithmetic", {"expr": expr}) == display


def test_roots_that_are_not_real_are_refused():
    assert "real number" in refusal("arithmetic", {"expr": "√-4"})
    assert "real square root" in refusal("root", number="-4")
    assert shown("root", {"degree": "cube"}, number="-8") == "-2"


@pytest.mark.parametrize("expr, display", [
    ("7x(x + 3)", "7x² + 21x"),  # x next to a bracket is a letter, not a times sign
    ("(x + 3)(2x − 1)", "2x² + 5x − 3"),
    ("x − x", "0"),
    ("f(x) = 3x + 2x", "5x"),
])
def test_simplify(expr, display):
    assert shown("simplify", {"expr": expr}) == display


@pytest.mark.parametrize("expr, display", [
    ("x² − 18x + 77", "(x − 7)(x − 11)"),
    ("x² + 6x + 9", "(x + 3)²"),
    ("−x² + 4", "−(x + 2)(x − 2)"),
    ("x^4 − 1", "(x + 1)(x − 1)(x² + 1)"),
    ("6xy + 9x", "3x(2y + 3)"),
    ("x² + 1", "x² + 1"),
])
def test_factor(expr, display):
    assert shown("factor", {"expr": expr}) == display


def test_quadratics_say_when_nothing_works_and_can_pick_one_answer():
    assert shown("solve_quadratic", {"equation": "x² + 4 = 0"}) == "no real solution"
    assert shown("solve_quadratic", {"equation": "x² = 121", "pick": "positive"}) == "11"
    assert "exactly one positive" in refusal("solve_quadratic", {"equation": "x² − 18x + 77 = 0", "pick": "positive"})
    assert "solve_linear" in refusal("solve_quadratic", {"equation": "x + 1 = 2"})


def test_inequalities():
    assert shown("solve_inequality", {"equation": "3 > x"}) == "x < 3"
    assert shown("solve_inequality", {"equation": "8x + 7 >= 12"}) == "x ≥ 5/8"
    assert "Every number works" in refusal("solve_inequality", {"equation": "x + 1 > x"})
    assert "No number works" in refusal("solve_inequality", {"equation": "x > x + 1"})


def test_systems_without_a_single_answer():
    assert shown("solve_system", {"equation": "x + y = 1; x + y = 2"}) == "no solution"
    assert shown("solve_system", {"equation": "x + y = 1; 2x + 2y = 2"}) == "every point on the line"
    assert "cancel out" in refusal("solve_system", {"equation": "0x + 0y = 1; x + y = 2"})


def test_an_estimate_that_is_far_off_says_so():
    say = run("estimate", {"expr": "101 − 99"})["steps"][0]["say"]
    assert "well off" in say[-1]


def test_rounding_halves_go_away_from_zero():
    assert shown("round_to", {"place": "ten"}, number="25") == "30"
    assert shown("round_to", {"place": "whole number"}, number="-2.5") == "-3"


def test_primes():
    assert "is prime" in " ".join(run("factors", number="61")["steps"][0]["say"])
    assert "isn't called prime" in " ".join(run("factors", number="1")["steps"][0]["say"])


def test_decimals():
    assert shown("decimal_form", number="3/4") == "0.75"
    assert shown("decimal_form", number="1/6") == "0.1666… (the 6 repeats)"


def test_shapes_keep_their_units():
    assert shown("box", length="1 m", width="50 cm", height="2 m") == "1 m³"
    assert shown("circle", {"pi": "exact"}, radius="5 m") == "25π m² (about 78.54)"
    assert shown("right_triangle", {"find": "short"}, side="5", other="13") == "12"
    assert "must be a length" in refusal("circle", radius="5 kg")
    assert "π" in refusal("circle", {"pi": "4"}, radius="5")
    assert "longest side" in refusal("right_triangle", {"find": "short"}, side="5", other="5")


def test_lines():
    assert shown("slope", {"find": "start"}, x1="3", y1="145", x2="7", y2="285") == "40"
    assert "no slope" in refusal("slope", x1="2", y1="4", x2="2", y2="5")


def test_moves_need_a_direction():
    assert "clockwise or counterclockwise" in refusal("move_point", {"move": "rotate 90"}, x="1", y="2")
    assert shown("move_point", {"move": "reflect across the line y = −x"}, x="-7", y="-9") == "(9, 7)"


def test_quartiles_leave_out_the_middle_value():
    nums = ["11", "14", "23", "31", "38"]
    assert shown("summary", {"find": "iqr"}, parts=nums) == "22"
    assert "Try mean" in refusal("summary", {"find": "vibes"}, parts=nums)


def test_an_answer_in_letters_cannot_feed_a_later_step():
    out = evaluate({"v": 1, "steps": [
        {"id": "a", "op": "simplify", "label": "tidy", "params": {"expr": "2x + 3x"}},
        {"id": "b", "op": "add", "inputs": {"parts": ["#a"]}},
    ]})
    assert not out["ok"] and "not one number" in out["error"]


def test_every_text_operation_refuses_nonsense_politely():
    for op, (_fn, roles, params) in OPERATIONS.items():
        if roles:
            continue
        for text in ("", "((", "3 +", "x = ", "= =", "√", "x^99", "9^9^9", "🙂", "1/0", "a" * 160):
            out = evaluate({"v": 1, "steps": [{"op": op, "params": {p: text for p in params}}]})
            assert out["ok"] or out["error"], (op, text)
