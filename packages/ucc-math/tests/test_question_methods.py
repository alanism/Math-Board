"""Methods for the assessment's own kinds of question: worked backwards, read off a picture, or
checked against rules. Each is compared with a separate way of getting the same answer."""
import random
from fractions import Fraction as F

import pytest

from test_topics import q, refusal, run, shown
from ucc_math.engine import TEXT_LIMITS, evaluate
from ucc_math.operations import OPERATIONS

PICK = random.Random(20261222)


def value(op, params=None, **inputs):
    out = run(op, params, **inputs)
    assert out["ok"], out
    return F(out["answer"]["value"])


def said(op, params=None, **inputs):
    return " ".join(run(op, params, **inputs)["steps"][0]["say"])


def some(low, high, below=1):
    return F(PICK.randint(low * below, high * below), below)


def test_going_back_undoes_going_forward():
    for _ in range(60):
        whole, p = some(1, 900, 4), some(1, 95)
        assert value("whole_from", part=str(whole * p / 100), share=f"{p} %") == whole
        assert value("before_change", {"change": "up"}, after=str(whole * (100 + p) / 100), percent=f"{p} %") == whole
        assert value("before_change", {"change": "down"}, after=str(whole * (100 - p) / 100), percent=f"{p} %") == whole
        a, b, h = some(1, 40, 2), some(1, 40, 2), some(1, 40, 2)
        assert value("side_from_around", around=str(value("rectangle_around", length=str(a), width=str(b))), side=str(a)) == b
        assert value("find_height", volume=str(a * b * h), base=str(a * b)) == h
        assert value("find_height", {"shape": "cone"}, volume=str(a * b * h / 3), base=str(a * b)) == h
        assert value("circle_size", {"known": "around"}, given=str(2 * F("3.14") * a)) == a
        assert value("circle_size", {"known": "area", "find": "diameter"}, given=str(F("3.14") * a * a)) == 2 * a
        factor = value("growth", rate=f"{-p} %")
        assert factor == 1 - p / 100 and value("growth", {"find": "percent"}, rate=str(factor)) == p


def test_groups_places_and_powers():
    for _ in range(60):
        total, each = PICK.randint(1, 500), PICK.randint(1, 40)
        assert value("left_over", total=str(total), group=str(each)) == total % each
        assert value("left_over", {"find": "last"}, total=str(total), group=str(each)) == (total % each or min(each, total))
        h, t, o = (PICK.randint(0, 25) for _ in range(3))
        places = {"places": "hundreds, tens, ones"}
        n = 100 * h + 10 * t + o
        assert value("place_value", places, parts=[str(h), str(t), str(o)]) == n
        assert value("place_value", {**places, "find": "tens"}, parts=[str(h), str(t), str(o)]) == n // 10 % 10
        assert value("place_value", {**places, "find": "hundreds"}, parts=[str(h), str(t), str(o)]) == n // 100
        a, b = PICK.randint(-6, 9), PICK.randint(-6, 9)
        for rule, both in (("multiply", F(2) ** a * F(2) ** b), ("divide", F(2) ** a / F(2) ** b), ("power", (F(2) ** a) ** b)):
            assert F(2) ** int(value("power_rule", {"rule": rule}, first=str(a), second=str(b))) == both


def test_a_mark_is_worth_what_counting_up_to_it_gives():
    for _ in range(60):
        low, one, spaces = some(-20, 20), some(1, 9, 4), PICK.randint(1, 20)
        k = PICK.randint(0, spaces)
        counted = low
        for _step in range(k):
            counted += one
        assert value("read_scale", low=str(low), high=str(low + one * spaces), spaces=str(spaces), marks=str(k)) == counted
    assert shown("read_scale", {"look": "clock"}, low="0 min", high="60 min", spaces="12", marks="11") == "55 min"
    assert shown("read_scale", {"look": "protractor"}, low="0", high="180", spaces="18", marks="13") == "130°"
    assert "between 0 and 4" in refusal("read_scale", low="0", high="1", spaces="4", marks="5")


@pytest.mark.parametrize("begins, ends, minutes", [
    ("9:40", "10:15", 35), ("11:50", "1:05", 75), ("11:30 am", "12:10 pm", 40), ("10:45 pm", "12:15 am", 90), ("13:20", "14:00", 40), ("8:05", "8:05", 0), ("7:00", "9:00", 120), ("9:00", "14:30", 330),
])
def test_time_that_passed(begins, ends, minutes):
    assert value("elapsed", {"begins": begins, "ends": ends}) == minutes


def test_counting_on_a_plot():
    values = [some(8, 24, 4) / 4 for _ in range(30)]
    parts = [str(v) for v in values]
    for where, fits in (("at least 3 1/2", lambda v: v >= 3.5), ("longer than 3 1/2", lambda v: v > 3.5), ("less than 3 1/2 in", lambda v: v < 3.5), ("exactly 3 1/2", lambda v: v == 3.5),
                        ("3.5 or less", lambda v: v <= 3.5), ("between 3 and 4 1/2", lambda v: 3 <= v <= 4.5)):
        assert value("count_where", {"where": where}, parts=parts) == sum(map(fits, values)), where
    assert "Try exactly" in refusal("count_where", {"where": "big ones"}, parts=parts)
    assert "are not counted" in said("count_where", {"where": "more than 6"}, parts=["6", "6", "7"])


def test_box_plots_and_tables():
    marks = {"low": "11", "q1": "17", "middle": "23", "q3": "29", "high": "44"}
    assert [value("five_numbers", {"find": f}, **marks) for f in ("median", "iqr", "range", "q3")] == [23, 12, 33, 29]
    assert "least to greatest" in refusal("five_numbers", **{**marks, "q1": "30"})
    cells = ["14", "21", "16", "9", "5", "2"]
    assert [value("two_way", {"columns": "3", "find": f}, parts=cells) for f in ("row 2", "column 3", "row 1 column 2", "total")] == [16, 18, 21, 67]
    assert "can't find" in refusal("two_way", {"columns": "3", "find": "row 3"}, parts=cells)
    assert "don't fill" in refusal("two_way", {"columns": "4"}, parts=cells)


def test_two_groups_by_listing_everyone():
    for _ in range(40):
        a, b = set(PICK.sample(range(40), PICK.randint(1, 30))), set(PICK.sample(range(40), PICK.randint(1, 30)))
        sizes = {"first": str(len(a)), "second": str(len(b)), "both": str(len(a & b))}
        for find, who in (("either", a | b), ("only first", a - b), ("only second", b - a), ("exactly one", a ^ b)):
            assert value("two_groups", {"find": find}, **sizes) == len(who)
    assert shown("independent", first="0.35", second="40 %", both="14 %") == "independent"
    assert shown("independent", first="1/4", second="1/2", both="1/5") == "not independent"
    assert "chances" in refusal("independent", first="12", second="20", both="3")


def test_centers_spreads_and_margins():
    assert value("groups_apart", first="41", second="26", spread="6") == F(5, 2)
    assert [value("margin", {"find": f}, estimate="57 %", give="4 %") for f in ("width", "low", "high")] == [8, 53, 61]
    assert shown("margin", estimate="57 %", give="4") == "8 percentage points"  # not 8% of anything
    assert value("summary", {"find": "mode"}, parts=["3", "8", "8", "5"]) == 8
    assert "tie" in refusal("summary", {"find": "mode"}, parts=["3", "3", "8", "8", "5"])


def test_sequences_by_writing_them_out():
    for _ in range(40):
        first, step, n = some(-9, 9), PICK.choice([-4, -1, 2, 7]), PICK.randint(4, 30)
        adds, multiplies = [first], [F(3)]
        for _step in range(n):
            adds.append(adds[-1] + step)
            multiplies.append(multiplies[-1] * 2)
        for terms in (adds, multiplies):
            start = [str(v) for v in terms[:4]]
            assert value("sequence", {"find": "term", "at": str(n)}, parts=start) == terms[n - 1]
            assert value("sequence", {"find": "place", "at": str(terms[n - 1])}, parts=start) == n
            assert value("sequence", {"find": "next"}, parts=start) == terms[4]
    assert "isn't in this list" in refusal("sequence", {"find": "place", "at": "10"}, parts=["2", "5", "8"])
    assert "each time" in refusal("sequence", parts=["1", "2", "4", "7"])


def test_lines():
    for _ in range(40):
        m, x, y = F(PICK.choice([-6, -3, -1, 1, 2, 5]), PICK.choice([1, 2, 4])), some(-8, 8), some(-8, 8)
        b = value("line_through", slope=str(m), x=str(x), y=str(y))
        assert m * x + b == y
        k = value("line_through", {"direction": "perpendicular", "find": "slope"}, slope=str(m), x=str(x), y=str(y))
        assert k * m == -1
        assert m * value("line_zero", slope=str(m), start=str(b)) + b == 0
    assert "never reaches 0" in refusal("line_zero", slope="0", start="5")
    assert "no slope" in refusal("line_through", {"direction": "perpendicular"}, slope="0", x="1", y="2")


def test_a_line_reads_the_same_from_either_point():
    one = said("slope", x1="3", y1="2", x2="-2", y2="-13")
    assert one == said("slope", x1="-2", y1="-13", x2="3", y2="2") and "across 5, up 15" in one


def test_combining_keeps_the_solution():
    # (4, −1) works in both equations, so it must work in the new one
    out = run("combine_equations", {"equation": "3x + 5y = 7; 2x − 6y = 14", "multiply": "-2"})
    assert out["answer"]["display"] == "−4x − 16y = 0"
    assert value("combine_equations", {"equation": "3x + 5y = 7; 2x − 6y = 14", "multiply": "-2", "pick": "y"}) == -16


def test_rules_pick_out_the_one_that_fits():
    rules = {"rules": "2x + 5y ≤ 60; x + y <= 15; x whole"}
    assert value("check_rules", {**rules, "options": "(12, 9); (6.5, 2); (8, 6)"}) == 3
    assert shown("check_rules", {**rules, "options": "(12, 9)"}) == "doesn't fit"
    assert shown("check_rules", {**rules, "options": "x = 1, y = 1; x = 2, y = 2"}) == "choices 1, 2"
    assert "no number for y" in refusal("check_rules", {**rules, "options": "x = 1"})


def test_someones_working():
    assert value("check_steps", {"lines": "9 × 4 = 36; 36 − 8 = 26; 26 ÷ 2 = 13"}) == 2
    assert value("check_steps", {"lines": "Move both points one place; 84 ÷ 7; 84 ÷ 7 = 12; So 8.4 ÷ 0.7 = 1.2", "expr": "8.4 ÷ 0.7"}) == 4
    assert value("check_steps", {"lines": "Move both points: 84 ÷ 70", "expr": "8.4 ÷ 0.7"}) == 1
    assert shown("check_steps", {"lines": "5 + 5 = 10; 10 × 2 = 20"}) == "no mistake found"
    assert "nothing to work out" in refusal("check_steps", {"lines": "I guessed"})


def test_angles():
    assert shown("angles", {"angles": "35; 95; ?", "rule": "triangle"}) == "50°"
    pair = {"angles": "x + 14; 3x − 8", "rule": "straight"}
    assert shown("angles", pair) == "57.5°" and value("angles", {**pair, "find": "second"}) == F("122.5") and value("angles", {**pair, "find": "x"}) == F("43.5")
    assert shown("angles", {"angles": "74; ?", "rule": "corresponding"}) == "74°"
    assert "0 or less" in refusal("angles", {"angles": "120; 75; ?", "rule": "triangle"})
    assert "missing angle goes" in refusal("angles", {"angles": "60; 60; 60", "rule": "triangle"})


def test_shapes_and_grid():
    assert shown("prism_surface", base="30 cm²", around="30 cm", height="8 cm") == "300 cm²"
    sides = {"opposite": "20", "adjacent": "21", "hypotenuse": "29"}
    s, c, t = (value("trig_ratio", {"find": f}, **sides) for f in ("sin", "cos", "tan"))
    assert s * s + c * c == 1 and s / c == t
    assert "right triangle" in refusal("trig_ratio", opposite="3", adjacent="4", hypotenuse="7")
    assert shown("fourth_corner", x1="-4", y1="2", x2="-1", y2="6", x3="5", y3="7") == "(2, 3)"
    assert "in a line" in refusal("fourth_corner", x1="0", y1="0", x2="1", y2="1", x3="3", y3="3")
    assert [value("quadrant", x=x, y=y) for x, y in (("2", "9"), ("-2", "9"), ("-2", "-9"), ("2", "-9"))] == [1, 2, 3, 4]
    assert "axis" in refusal("quadrant", x="0", y="4")


def test_ratios_and_tiles():
    assert shown("ratio_fraction", this="6 cats", other="15 dogs") == "2/5 (0.4)"
    assert shown("ratio_fraction", {"find": "of all"}, this="6 cats", other="15 dogs") == "2/7 (about 0.286)"
    assert value("zero_pairs", plus="3", minus="11") == 8 and "add 8 + tiles" in said("zero_pairs", plus="3", minus="11")
    assert shown("opposite", number="17 °C") == "-17°C" and value("change", start="31", end="12") == -19
    assert value("times_as", this="4.5", than="1.5") == 3 and value("scale_factor", before="-6", after="-15") == F(5, 2)
    assert value("resize", length="14", factor="0.25") == F(7, 2) and value("repeat_factor", factor="3", times="4") == 81


def test_temperatures_and_angles_do_not_mix_with_counts():
    assert "can't be compared" in refusal("add", parts=["20 °C", "68 °F"])
    assert "can't be compared" in refusal("add", parts=["20 °", "3 cans"])


def test_odd_numbers_and_settings_never_crash():
    numbers = ["0", "-1", "7", "1/3", "999999999999", "0.0001"]
    units = ["", "%", "cm", "cm²", "cm³", "$", "people", "°"]
    words = ["", "median", "row 1", "tens, ones", "3", "-16", "x + 5; 2x", "at least 2", "9:40", "3 + 4 = 8", "x > 0", "(1, 2)", "1/0", "up", "x = 1; y = 2"]
    for op, (_fn, roles, params) in OPERATIONS.items():
        for _ in range(40):
            unit = PICK.choice(units)
            one = lambda: q(f"{PICK.choice(numbers)} {unit}".strip())  # noqa: B023, E731
            inputs = {r: [one() for _ in range(PICK.randint(1, 5))] if r == "parts" else one() for r in roles}
            out = evaluate({"v": 1, "steps": [{"op": op, "inputs": inputs, "params": {p: PICK.choice(words) for p in params}}]})
            assert out["ok"] or out["error"], op


def test_long_settings_are_refused():
    for name, limit in TEXT_LIMITS.items():
        op = next(o for o, (_f, _r, params) in OPERATIONS.items() if name in params)
        inputs = {r: [q("1")] if r == "parts" else q("1") for r in OPERATIONS[op][1]}
        assert "short text" in evaluate({"v": 1, "steps": [{"op": op, "inputs": inputs, "params": {name: "1" * (limit + 1)}}]})["error"]
