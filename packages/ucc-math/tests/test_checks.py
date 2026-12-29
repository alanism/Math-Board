"""Every step can be checked another way, and the check is worked out from the step's own result."""

import json

from ucc_math.engine import run


def work(steps, **knowns):
    return json.loads(run(json.dumps({"v": 1, "knowns": {k: {"value": v, "unit": u} for k, (v, u) in knowns.items()}, "steps": steps})))


JACKET = [
    {"id": "off", "op": "percent_of", "inputs": {"whole": "#price", "percent": "#cut"}},
    {"id": "sale", "op": "subtract", "inputs": {"whole": "#price", "part": "#off"}},
    {"id": "taxed", "op": "percent_of", "inputs": {"whole": "#sale", "percent": "#tax"}},
    {"id": "pay", "op": "add", "inputs": {"parts": ["#sale", "#taxed"]}},
    {"id": "buy", "op": "enough", "inputs": {"have": "#have", "need": "#pay"}},
]


def test_a_whole_problem_can_be_checked_step_by_step():
    out = work(JACKET, price=("80", "$"), cut=("25", "%"), tax=("5", "%"), have=("62.5", "$"))
    assert out["answer"]["display"] == "No, $0.50 short"
    assert [s["check"] for s in out["steps"]] == [
        "1% of $80 is $0.80, and 25 of those make $20.",
        "Put it back: $60 + $20 = $80.",
        "1% of $60 is $0.60, and 5 of those make $3.",
        "Take $3 back off $63 and you have $60, the other piece.",
        "$62.50 + $0.50 = $63.",
    ]


def test_packs_are_checked_from_both_sides():
    out = work([{"op": "round_up_packs", "inputs": {"need": "#n", "per_pack": "#p"}}], n=("130", "m²"), p=("30", "m²"))
    assert out["steps"][0]["check"] == "4 would give 120 m², which isn't enough. 5 give 150 m², which is."


def test_a_check_that_would_only_nearly_add_up_is_left_out():
    out = work([{"op": "share", "inputs": {"total": "#t", "by": "#b"}}], t=("100", "$"), b=("3", "people"))
    assert "about" not in out["steps"][0].get("check", "")


def test_a_usual_value_says_what_pulls_the_average():
    pay = {f"w{i}": (v, "$") for i, v in enumerate(["12", "13", "13", "14", "48"])}
    step = work([{"op": "typical", "inputs": {"parts": [f"#{k}" for k in pay]}}], **pay)["steps"][0]
    assert step["say"][-1] == "4 of the 5 values are below that average. The high end pulls it up: without the $48, the average of the others is $13."
    assert step["check"] == "Count from $13: 1 below it, 2 above it, 2 exactly on it."
    assert step["picture"]["found"] == "the $48 pulls the average up, away from the rest"
