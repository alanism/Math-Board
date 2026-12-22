"""How numbers go together: what's left over, the whole behind a part, opposites, powers, places."""

from __future__ import annotations

import re
from fractions import Fraction

from . import expressions as _expr
from .numbers import exact_text, friendly
from .outcome import Outcome, OperationError, _countlike, _n, _same, _x, choose, worded
from .quantity import Quantity, show
from .surds import needs_roots
from .units import NONE


def _mark(v: Fraction, label: str, **more: object) -> dict:
    return {"value": exact_text(v), "label": label, **more}


def _paren(v: Fraction) -> str:
    return _expr.x(v) if v >= 0 else f"({_expr.x(v)})"


def _whole(q: Quantity, what: str, most: int = 10**9) -> int:
    if q.value.denominator != 1 or not 0 <= q.value <= most:
        raise OperationError(f"The {what} must be a whole number{f' up to {most:,}' if most < 10**9 else ''}.")
    return int(q.value)


# ---- groups and what's left ---------------------------------------------------------------
_LEFT = {"": "left", "left": "left", "left over": "left", "remainder": "left", "last": "last", "last group": "last", "groups": "groups", "full groups": "groups"}


def left_over(total: Quantity, group: Quantity, find: str = "", **_: object) -> Outcome:
    """Fill groups one at a time: how many are full, what is left, or what is in the last one."""
    want = choose(find, _LEFT, "thing to find")
    each = group if _countlike(total) and _countlike(group) else _same(total, group, "The total and one group must be the same kind of thing")
    if each.value <= 0 or total.value < 0:
        raise OperationError("One group must hold more than 0, and the total can't be less than 0.")
    full = total.value // each.value
    used = full * each.value
    left = Quantity(total.value - used, total.unit)
    say = [f"Fill one group after another with {friendly(each.value)}. {friendly(full)} full group{'' if full == 1 else 's'} use{'s' if full == 1 else ''} {show(used, total.unit)}.",
           f"That leaves {_n(left)}, not enough for another full group." if left.value else "Nothing is left over: every group is full."]
    result = Quantity(full, NONE) if want == "groups" else left
    if want == "last" and not left.value and full:
        result = Quantity(each.value, total.unit)
        say.append(f"So the last group is a full one, with {_n(result)}.")
    return Outcome(result, say=say, math=[f"{_x(full)} × {_x(each.value)} = {_x(used)}", f"{_x(total.value)} − {_x(used)} = {_x(left.value)}"], kind="filling groups",
                   picture={"type": "fill_groups", "total": total.as_json(), "each": Quantity(each.value, total.unit).as_json(), "full": _x(full), "left": left.as_json(), "find": want})


# ---- back to the whole ------------------------------------------------------------------------
def _back(part: Quantity, percent: Fraction, whole: Quantity, now: str) -> dict:
    return {"type": "share_back", "part": part.as_json(), "whole": whole.as_json(), "percent": exact_text(percent), "now": now}


def whole_from(part: Quantity, share: Quantity, **_: object) -> Outcome:
    """The whole, when a part of it is known: 35% of it is 84, or 2/9 of it is 14."""
    if share.unit.dim != "none" or share.value <= 0:
        raise OperationError("Say what share the part is, like 35% or 2/9.")
    as_pct = share.unit.symbol == "%" or share.value > 1
    ratio = share.value / 100 if as_pct else share.value
    whole = Quantity(part.value / ratio, part.unit)
    if as_pct:
        one = Quantity(part.value / share.value, part.unit)
        say = [f"{friendly(share.value)}% is {_n(part)}, so 1% is {_n(part)} ÷ {friendly(share.value)} = {_n(one)}.",
               f"The whole is 100%: 100 of those make {_n(whole)}."]
        math = [f"{_x(part.value)} ÷ {_x(share.value)} = {_x(one.value)}", f"{_x(one.value)} × 100 = {_x(whole.value)}"]
    else:
        top, bottom = ratio.numerator, ratio.denominator
        one = Quantity(part.value / top, part.unit)
        say = [f"{_expr.f(ratio)} means {top} of {bottom} equal pieces, and those {top} make {_n(part)}. One piece is {_n(part)} ÷ {top} = {_n(one)}.",
               f"The whole is all {bottom} pieces: {_n(whole)}."]
        math = [f"{_x(part.value)} ÷ {top} = {_x(one.value)}", f"{_x(one.value)} × {bottom} = {_x(whole.value)}"]
    return Outcome(whole, say=say, math=math, kind="the whole from a part", picture=_back(part, ratio * 100, whole, "that part"))


_CHANGE = {"up": "up", "raise": "up", "increase": "up", "more": "up", "tax": "up", "tip": "up",
           "down": "down", "off": "down", "discount": "down", "decrease": "down", "less": "down"}


def before_change(after: Quantity, percent: Quantity, change: str = "", **_: object) -> Outcome:
    """The amount before a percent change, from the amount after it."""
    if percent.unit.dim != "none" or percent.value < 0:
        raise OperationError("The percent should be a plain percentage, like 20%.")
    way = choose(change, _CHANGE, "direction")
    p = percent.value
    now = 100 + p if way == "up" else 100 - p
    if now <= 0:
        raise OperationError("Taking off 100% or more leaves nothing to work back from.")
    before = Quantity(after.value * 100 / now, after.unit)
    slip = Quantity(after.value * (100 - p if way == "up" else 100 + p) / 100, after.unit)
    return Outcome(
        before,
        say=[f"The amount before is the whole, 100%. {'Going up' if way == 'up' else 'Taking off'} {friendly(p)}% makes {_n(after)} equal to {friendly(now)}% of it.",
             f"So 1% is {_n(after)} ÷ {friendly(now)}, and 100% is {_n(before)}.",
             f"Check it forwards: {friendly(p)}% of {_n(before)} is {show(before.value * p / 100, before.unit)}, and {_n(before)} {'plus' if way == 'up' else 'minus'} that is {_n(after)}."
             + (f" Changing {_n(after)} by {friendly(p)}% instead would give {_n(slip)}, because that takes the percent of the wrong amount." if p and slip.value > 0 else "")],
        math=[f"100% {'+' if way == 'up' else '−'} {_x(p)}% = {_x(now)}%", f"{_x(after.value)} ÷ {_x(now / 100)} = {_x(before.value)}"],
        kind="before a percent change",
        picture=_back(after, now, before, "after the change"),
    )


# ---- above and below zero -------------------------------------------------------------------------
def opposite(number: Quantity, **_: object) -> Outcome:
    other = Quantity(-number.value, number.unit)
    size = show(abs(number.value), number.unit)
    if not number.value:
        say = ["0 is its own opposite: it is no distance from itself."]
    else:
        say = [f"{_n(number)} is above 0, or to the right of it on a flat line." if number.value > 0 else f"{_n(number)} is {size} below 0, or to the left of it on a flat line.",
               f"The opposite is just as far on the other side: {_n(other)}."]
    return Outcome(other, say=say, math=[f"−{_paren(number.value)} = {_expr.x(other.value)}" if number.value < 0 else f"{_expr.x(number.value)} → {_expr.x(other.value)}"], kind="the opposite number",
                   picture={"type": "number_line", "marks": [_mark(number.value, _n(number)), _mark(Fraction(0), "0"), _mark(other.value, _n(other), answer=True)]})


def change(start: Quantity, end: Quantity, **_: object) -> Outcome:
    b = _same(start, end, "The start and the end must measure the same thing")
    by = Quantity(b.value - start.value, start.unit)
    say = [f"It starts at {_n(start)} and ends at {_n(b)}.",
           f"That is {show(abs(by.value), by.unit)} {'up' if by.value > 0 else 'down'}, so the change is {_n(by)}." if by.value else "It ends where it started, so the change is 0."]
    return Outcome(by, say=say, math=[f"{_x(b.value)} − {_paren(start.value)} = {_x(by.value)}"], kind="how much it changed",
                   picture={"type": "number_line", "marks": [_mark(start.value, _n(start), dot=True), _mark(b.value, _n(b), dot=True), _mark(Fraction(0), "0")], "jump": _n(by)})


def zero_pairs(plus: Quantity, minus: Quantity, **_: object) -> Outcome:
    """+1 and −1 tiles: each pair makes 0. How many more of the shorter kind make the whole lot 0."""
    p, m = _whole(plus, "number of + tiles", 1000), _whole(minus, "number of − tiles", 1000)
    pairs, need = min(p, m), abs(p - m)
    say = [f"One + tile and one − tile together make 0. {pairs} such pair{'' if pairs == 1 else 's'} can be made."]
    if need:
        kind = "+" if p > m else "−"
        say.append(f"That leaves {need} {kind} tile{'' if need == 1 else 's'} without a partner, so the tiles show {_expr.x(Fraction(p - m))}. To reach 0, add {need} {'−' if p > m else '+'} tile{'' if need == 1 else 's'}.")
    else:
        say.append("Every tile has a partner, so the tiles already show 0.")
    return Outcome(Quantity(Fraction(need), NONE), say=say, math=[f"{p} − {m} = {_expr.x(Fraction(p - m))}"], kind="making zero", picture={"type": "tiles", "plus": p, "minus": m, "need": need})


# ---- powers and places ------------------------------------------------------------------------------
_POWER = {"": "multiply", "multiply": "multiply", "times": "multiply", "product": "multiply", "divide": "divide", "quotient": "divide", "power": "power", "power of a power": "power"}


def power_rule(first: Quantity, second: Quantity, rule: str = "", **_: object) -> Outcome:
    """The exponent when powers of the same number are multiplied, divided, or raised to a power."""
    how = choose(rule, _POWER, "rule")
    a, b = first.value, second.value
    A, B = _expr.x(a), _expr.x(b)
    small = a.denominator == b.denominator == 1 and 0 < a <= 9 and 0 < b <= 9
    if how == "multiply":
        v, sign = a + b, "+"
        say = [f"An exponent counts how many times the number is multiplied. {A} of them and then {B} more make {_expr.x(v)}." if small else
               f"Multiplying powers of the same number puts their counts together, so add the exponents: {A} + {_paren(b)} = {_expr.x(v)}."]
    elif how == "divide":
        v, sign = a - b, "−"
        say = [f"An exponent counts how many times the number is multiplied. Dividing cancels {B} of the {A}, which leaves {_expr.x(v)}." if small and a >= b else
               f"Dividing powers of the same number cancels, so take the exponents away: {A} − {_paren(b)} = {_expr.x(v)}."]
    else:
        v, sign = a * b, "×"
        say = [f"The outside exponent says to use the inside power {B} times. {B} lots of {A} is {_expr.x(v)}." if b.denominator == 1 and b > 0 else
               f"A power raised to a power multiplies the exponents: {_paren(a)} × {_paren(b)} = {_expr.x(v)}."]
    if v < 0:
        say.append(f"A negative exponent means 1 divided by the number that many times, so {_expr.x(v)} is {_expr.x(-v)} divisions.")
    return Outcome(Quantity(v, NONE), say=say, math=[f"{A} {sign} {_paren(b)} = {_expr.x(v)}"], kind="exponents",
                   picture={"type": "copies", "first": A, "second": B, "rule": how, "small": small, "result": _expr.x(v)})


_PLACE_NAMES = ["millions", "hundred thousands", "ten thousands", "thousands", "hundreds", "tens", "ones", "tenths", "hundredths", "thousandths"]
_PLACE_SIZE = {name: Fraction(10) ** (6 - i) for i, name in enumerate(_PLACE_NAMES)}
_PLACE_KEYS = {**{n: n for n in _PLACE_NAMES}, **{n[:-1]: n for n in _PLACE_NAMES}, "units": "ones"}


def place_value(parts: list[Quantity], places: str = "", find: str = "", **_: object) -> Outcome:
    """The number that so many hundreds, tens and ones make, regrouping when there are 10 or more."""
    names = [choose(p, _PLACE_KEYS, "place") for p in re.split(r"[;,]", places) if p.strip()]
    if len(names) != len(parts):
        raise OperationError("Name one place for each number, like hundreds, tens, ones.")
    if [_PLACE_SIZE[n] for n in names] != sorted({_PLACE_SIZE[n] for n in names}, reverse=True):
        raise OperationError("List the places from the biggest to the smallest, each once.")
    counts = [_whole(q, f"number of {n}", 9999) for q, n in zip(parts, names)]
    total = sum((c * _PLACE_SIZE[n] for c, n in zip(counts, names)), Fraction(0))
    say = [", ".join(f"{c} {n if c != 1 else n[:-1]} {'is' if c == 1 else 'are'} {_expr.x(c * _PLACE_SIZE[n])}" for c, n in zip(counts, names)) + "."]
    after = list(counts)
    for i in range(len(names) - 1, 0, -1):
        ratio = _PLACE_SIZE[names[i - 1]] / _PLACE_SIZE[names[i]]
        up = after[i] // int(ratio)
        if up:
            say.append(f"{int(ratio)} {names[i]} trade for 1 {names[i - 1][:-1]}: {after[i]} {names[i]} become {up} more {names[i - 1] if up != 1 else names[i - 1][:-1]} and {after[i] % int(ratio)} {names[i]}. "
                       f"That makes {after[i - 1]} + {up} = {after[i - 1] + up} {names[i - 1]}.")
            after[i - 1] += up
            after[i] %= int(ratio)
    say.append(f"Altogether that is {friendly(total)}.")
    result = Quantity(total, NONE)
    if find:
        place = choose(find, _PLACE_KEYS, "place")
        if place not in names:
            raise OperationError(f"There are no {place} in this one.")
        result = Quantity(Fraction(after[names.index(place)]), NONE)
        say.append(f"So once they are regrouped there {'is' if result.value == 1 else 'are'} {_n(result)} {place if result.value != 1 else place[:-1]}.")
    return Outcome(result, say=say, math=[" + ".join(f"{c} × {_expr.x(_PLACE_SIZE[n])}" for c, n in zip(counts, names)) + f" = {_expr.x(total)}"], kind="place value",
                   picture={"type": "place_blocks", "places": [{"name": n, "count": c, "after": a} for n, c, a in zip(names, counts, after)], "total": friendly(total), "find": find})


def times_as(this: Quantity, than: Quantity, **_: object) -> Outcome:
    """How many times as large one amount is as another."""
    b = _same(this, than, "Both must measure the same thing")
    if b.value <= 0 or this.value < 0:
        raise OperationError("The amount it's compared with must be more than 0.")
    k = this.value / b.value
    return Outcome(Quantity(k, NONE), say=[f"Use {_n(b)} as the measure and see how many times it fits into {_n(this)}: {friendly(k)}.", f"So {_n(this)} is {friendly(k)} times as large as {_n(b)}."],
                   math=[f"{_x(this.value)} ÷ {_x(b.value)} = {_x(k)}"], kind="how many times as large",
                   picture={"type": "fits", "total": this.as_json(), "by": b.as_json(), "times": _x(k)})


# ---- sizes compared ---------------------------------------------------------------------------------------
def scale_factor(before: Quantity, after: Quantity, **_: object) -> Outcome:
    b = _same(before, after, "Before and after must measure the same thing")
    if before.value == 0:
        raise OperationError("Nothing can be stretched from 0. Use a part of the shape that isn't 0.")
    k = b.value / before.value
    words = "the same size" if abs(k) == 1 else "bigger" if abs(k) > 1 else "smaller"
    say = [f"What was {_n(before)} became {_n(b)}. Divide new by old to see what every length was multiplied by: {_expr.x(k)}.",
           f"A scale factor {'of 1 leaves it' if k == 1 else 'above 1 makes it' if abs(k) > 1 else 'between 0 and 1 makes it' if 0 < k < 1 else 'like this makes it'} {words}."]
    return Outcome(Quantity(k, NONE), say=say, math=[f"{_x(b.value)} ÷ {_paren(before.value)} = {_x(k)}"], kind="scale factor",
                   picture={"type": "resize", "before": before.as_json(), "after": b.as_json(), "factor": _expr.x(k), "find": "factor"})


def resize(length: Quantity, factor: Quantity, **_: object) -> Outcome:
    if factor.unit.dim != "none" or factor.value <= 0 or length.value <= 0:
        raise OperationError("A length and a scale factor must both be more than 0.")
    k = factor.value / 100 if factor.unit.symbol == "%" else factor.value
    out = Quantity(length.value * k, length.unit)
    say = [f"A scale factor of {_expr.x(k)} multiplies every length by {_expr.x(k)}, wherever the shape sits.", f"{_n(length)} becomes {_n(out)}.",
           "Angles stay as they were; only the lengths change."]
    return Outcome(out, say=say, math=[f"{_x(length.value)} × {_x(k)} = {_x(out.value)}"], kind="scaling a length",
                   picture={"type": "resize", "before": length.as_json(), "after": out.as_json(), "factor": _expr.x(k), "find": "after"})


# ---- someone's working -------------------------------------------------------------------------------------
_MATHS = re.compile(r"[\d(√−\-][\d\s.,()\[\]+−\-×÷*/^√=%⁰¹²³⁴⁵⁶⁷⁸⁹⁻]*")


def _maths_in(line: str) -> str:
    """The longest run of numbers and signs in a line: 'So 8.4 ÷ 0.7 = 12' → '8.4 ÷ 0.7 = 12'."""
    runs = [m.strip().rstrip(".,").strip() for m in _MATHS.findall(line)]
    runs = [r for r in runs if re.search(r"\d", r) and re.search(r"[\d)⁰-⁹²³¹]\s*[+−\-×÷*/^=]\s*[\d(√−\-]", r)]
    return max(runs, key=lambda r: ("=" in r, len(r)), default="")


def _side(text: str) -> Fraction:
    tree = _expr.parse(text)
    if needs_roots(tree):
        raise OperationError("I can't check a line with a root in it.")
    return _expr.arithmetic(tree)[0]


def check_steps(lines: str = "", expr: str = "", **_: object) -> Outcome:
    """Someone's working, line by line: the first line that isn't true."""
    rows = [r.strip() for r in re.split(r"[;\n]", lines) if r.strip()]
    if not 1 <= len(rows) <= 12:
        raise OperationError("Give the working as 1 to 12 lines with ; between them.")
    say, out, wrong = [], [], 0
    try:
        goal = _side(expr) if expr.strip() else None
        for i, row in enumerate(rows, 1):
            maths = _maths_in(row)
            good: bool | None = None
            if "=" in maths:
                sides = [s for s in maths.split("=")]
                values = [_side(s) for s in sides]
                good = len(set(values)) == 1
                if not good:
                    j = next(k for k in range(1, len(values)) if values[k] != values[0])
                    why = f"{sides[0].strip()} is {friendly(values[0])}, but {sides[j].strip()} is {friendly(values[j])}" if len(_expr.tokens(sides[j], False)) > 1 and values[j] != values[0] and not re.fullmatch(r"\s*[−-]?[\d.,]+\s*", sides[j]) else f"{sides[0].strip()} is {friendly(values[0])}, not {sides[j].strip()}"
            elif maths and goal is not None:
                value = _side(maths)
                good = value == goal
                why = f"{maths} is {friendly(value)}, but the exercise is {friendly(goal)}"
            say.append(f"Line {i} is words, so read that one yourself." if good is None else f"Line {i} is true." if good else f"Line {i} isn't true: {why}.")
            out.append({"text": row, "good": good})
            if good is False:
                wrong = i
                break
    except _expr.ExpressionError as err:
        raise OperationError(str(err)) from None
    if all(r["good"] is None for r in out):
        raise OperationError("There's nothing to work out in these lines.")
    out += [{"text": r, "good": None} for r in rows[len(out):]]
    if wrong:
        say.append(f"So the first mistake is in line {wrong}." + (" Lines after it start from a wrong number, so they can't be relied on." if wrong < len(rows) else ""))
    else:
        say.append("Every line that can be worked out is true.")
    return Outcome(Quantity(Fraction(wrong), NONE) if wrong else worded("no mistake found"), say=say, math=[f"first mistake: line {wrong}" if wrong else "every line checks"],
                   kind="checking someone's working", picture={"type": "checks", "rows": out, "wrong": wrong})


OPERATIONS = {
    "left_over": (left_over, ("total", "group"), ("find",)),
    "whole_from": (whole_from, ("part", "share"), ()),
    "before_change": (before_change, ("after", "percent"), ("change",)),
    "opposite": (opposite, ("number",), ()),
    "change": (change, ("start", "end"), ()),
    "zero_pairs": (zero_pairs, ("plus", "minus"), ()),
    "power_rule": (power_rule, ("first", "second"), ("rule",)),
    "place_value": (place_value, ("parts",), ("places", "find")),
    "times_as": (times_as, ("this", "than"), ()),
    "scale_factor": (scale_factor, ("before", "after"), ()),
    "resize": (resize, ("length", "factor"), ()),
    "check_steps": (check_steps, (), ("lines", "expr")),
}
