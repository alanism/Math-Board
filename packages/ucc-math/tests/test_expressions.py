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
    ("15% of 80", "12"),
    ("0.1 + 0.2", "0.3"),
    ("-3 + 5", "2"),
    ("[4 + 2] ÷ 3", "2"),
])
def test_arithmetic(expr, display):
    assert answer("arithmetic", "expr", expr)[0] == display


def test_fraction_working_is_taught_the_school_way():
    _, say = answer("arithmetic", "expr", "3/4 + 2/3")
    assert "the same bottom is 12, so 9/12 + 8/12 = 17/12" in say[0]
    _, say = answer("arithmetic", "expr", "3/4 ÷ 2/3")
    assert "flip the second and multiply" in say[0]
    _, say = answer("arithmetic", "expr", "2 + 3 × 4")
    assert say[0].startswith("Brackets first") and "3 × 4 = 12" in say[1]


@pytest.mark.parametrize("eq, display", [
    ("3x + 5 = 20", "5"),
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
