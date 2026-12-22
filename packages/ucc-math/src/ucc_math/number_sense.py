"""Rounding, estimating, roots of one number, factors, and decimals that end or repeat."""

from __future__ import annotations

from fractions import Fraction
from math import lcm

from . import expressions as _expr
from .numbers import exact_text, friendly, group_thousands
from .outcome import Outcome, OperationError, ShownResult, _n, _x, about, choose, describe
from .quantity import Quantity, show
from .surds import iroot, plain, power, prime_factors, rounded_root, surd_text, value_of
from .units import NONE, edge_of, side_of

_PLACES = {
    "thousandth": Fraction(1, 1000), "hundredth": Fraction(1, 100), "tenth": Fraction(1, 10),
    "whole number": Fraction(1), "ten": Fraction(10), "hundred": Fraction(100), "thousand": Fraction(1000),
    "ten thousand": Fraction(10**4), "hundred thousand": Fraction(10**5), "million": Fraction(10**6),
}
_PLACE_WORDS = {
    **{name: name for name in _PLACES}, **{name + "s": name for name in _PLACES},
    "whole": "whole number", "one": "whole number", "ones": "whole number", "integer": "whole number", "unit": "whole number",
    "1": "whole number", "10": "ten", "100": "hundred", "1000": "thousand", "10000": "ten thousand",
    "100000": "hundred thousand", "1000000": "million", "0.1": "tenth", "0.01": "hundredth", "0.001": "thousandth",
    "cent": "hundredth", "dollar": "whole number",
}


def _place(place: str) -> tuple[str, Fraction]:
    words = (place or "").lower().removeprefix("the ").removeprefix("nearest ")
    name = choose(words, _PLACE_WORDS, "place to round to")
    return name, _PLACES[name]


def nearest(v: Fraction, step: Fraction) -> Fraction:
    """To the nearest step, halves away from zero, as taught in school."""
    size = abs(v) / step
    return (-1 if v < 0 else 1) * Fraction((2 * size.numerator + size.denominator) // (2 * size.denominator)) * step


def _mark(v: Fraction, label: str, **more: object) -> dict:
    return {"value": exact_text(v), "label": label, **more}


def round_to(number: Quantity, place: str = "", **_: object) -> Outcome:
    name, step = _place(place)
    v, unit = number.value, number.unit
    result = Quantity(nearest(v, step), unit)
    if result.value == v:
        return Outcome(
            number, say=[f"{_n(number)} is already exact to the nearest {name}, so it stays as it is."], math=[f"{_x(v)} = {_x(v)}"], kind="rounding",
            picture={"type": "number_line", "marks": [_mark(v - step, show(v - step, unit)), _mark(v, _n(number), dot=True), _mark(v + step, show(v + step, unit))]},
        )
    low = Fraction(v / step // 1) * step
    high = low + step
    to_low, to_high = v - low, high - v
    lo, hi = show(low, unit), show(high, unit)
    if to_low == to_high:
        why = f"It is exactly halfway, and halves round away from 0: {_n(result)}."
    else:
        why = f"It is {show(to_low, unit)} from {lo} and {show(to_high, unit)} from {hi}, so {_n(result)} is nearer."
    return Outcome(
        result,
        say=[f"To the nearest {name}, {_n(number)} sits between {lo} and {hi}.", why],
        math=[f"{_x(v)} ≈ {_x(result.value)}"],
        kind="rounding",
        picture={"type": "number_line", "marks": [_mark(low, lo), _mark(high, hi), _mark(v, _n(number), dot=True)], "ring": exact_text(result.value)},
    )


def _easy(v: Fraction) -> Fraction:
    """A number that's easy to work with and still close: 39.8 → 40, 0.19 → 0.2, 16.1 → 16."""
    if v == 0:
        return v
    step = Fraction(1)
    while step * 10 <= abs(v):
        step *= 10
    while step > abs(v):
        step /= 10
    one = nearest(v, step)
    return one if abs(one - v) <= abs(v) / 10 else nearest(v, step / 10)


def _how_close(rough: Fraction, exact: Fraction) -> str:
    if abs(rough - exact) <= abs(exact) / 4:
        return f"The exact answer is {friendly(exact)}, so the estimate is in the right range."
    return f"The exact answer is {friendly(exact)}. The estimate is well off here, because small changes matter a lot when the numbers nearly cancel."


def estimate(expr: str = "", **_: object) -> Outcome:
    try:
        tree = _expr.parse(expr)
        changed: list[str] = []

        def ease(n: _expr.Node | None) -> _expr.Node | None:
            if n is None:
                return None
            if n.op == "^":
                return _expr.Node("^", left=ease(n.left), right=n.right)
            if n.op != "num":
                return _expr.Node(n.op, text=n.text, left=ease(n.left), right=ease(n.right))
            v = _easy(n.value)  # type: ignore[arg-type]
            if v != n.value:
                changed.append(f"{n.text} is close to {_expr.x(v)}")
            return _expr.Node("num", value=v, text=_expr.x(v))

        easy = ease(tree)
        rough, say, math, _f = _expr.arithmetic(easy)  # type: ignore[arg-type]
        exact, _s, _m, _f = _expr.arithmetic(tree)
    except _expr.ExpressionError as err:
        raise OperationError(str(err)) from None
    result = about(Quantity(rough, NONE)) if changed else Quantity(rough, NONE)
    swap = f"Swap each number for an easy one nearby: {', '.join(changed)}." if changed else "These numbers are already easy, so this is exact."
    return Outcome(
        result,
        say=[swap, *say, *([_how_close(rough, exact)] if changed else [])],
        math=[math[0].replace(" = ", " ≈ " if changed else " = ")],
        kind="estimating",
        picture={"type": "arithmetic", "expr": expr, "lines": [line for line in [swap, *say] if "=" in line or line == swap], "value": result.text()},
    )


_ROOTS = {"2": "square", "square": "square", "": "square", "3": "cube", "cube": "cube"}


def root(number: Quantity, degree: str = "square", place: str = "", **_: object) -> Outcome:
    kind = choose(degree, _ROOTS, "kind of root")
    k = 2 if kind == "square" else 3
    v, unit = number.value, number.unit
    out_unit = NONE
    if unit.dim not in ("none", "count"):
        side = side_of(unit) if k == 2 else edge_of(unit)
        if side is None:
            raise OperationError(f"A {kind} root needs {'an area, to find the side of a square' if k == 2 else 'a volume, to find the edge of a cube'}, or a plain number, not {describe(unit)}.")
        out_unit = side
    elif unit.symbol == "%":
        raise OperationError("Write the percent as a plain number first.")
    if v < 0 and k == 2:
        raise OperationError("No real number times itself makes a negative, so there is no real square root.")
    size, sign = abs(v), -1 if v < 0 else 1
    try:
        exact = value_of(power(plain(size), Fraction(1, k)))
        simplest = surd_text(power(plain(size), Fraction(1, k)))
    except _expr.ExpressionError:  # too big to take apart; still fine to round
        exact, simplest = None, ""
    symbol = "√" if k == 2 else "∛"
    by_itself = " × ".join
    shape = f"a square with area {_n(number)} has sides of" if k == 2 else f"a cube holding {_n(number)} has edges of"
    if exact is not None:
        result = Quantity(sign * exact, out_unit)
        r = _expr.x(result.value) if result.value >= 0 else f"({_expr.x(result.value)})"
        say = [f"Find the number that makes {friendly(v)} when {'multiplied by itself' if k == 2 else 'three of it are multiplied together'}: {by_itself([r] * k)} = {_expr.x(v)}."]
        say.append(f"So {shape} {_n(result)}." if v > 0 else f"So {symbol}{_expr.x(v)} = {_n(result)}.")
        if place:
            name, step = _place(place)
            if nearest(result.value, step) != result.value:
                result = about(Quantity(nearest(result.value, step), out_unit))
                say.append(f"To the nearest {name}, that is {_n(result)}.")
        return Outcome(result, say=say, math=[f"{symbol}{_expr.x(v)} = {_expr.x(sign * exact)}"], kind=f"{kind} root",
                       picture=_root_picture(number, result, k, exact))
    name, step = _place(place or "tenth")
    low = Fraction(iroot(size.numerator // size.denominator, k))
    close = rounded_root(size, k, step)
    result = about(Quantity(sign * close, out_unit))
    power_word = "²" if k == 2 else "³"
    say = [f"{_x(low)}{power_word} = {_x(low**k)} and {_x(low + 1)}{power_word} = {_x((low + 1)**k)}, and {friendly(size)} is between them. So the root is between {_x(low)} and {_x(low + 1)}."]
    if step < 1:
        other = close + step if close**k < size else close - step
        a, b = sorted((close, other))
        say.append(f"Closer in: {_x(a)}{power_word} = {friendly(a**k)} and {_x(b)}{power_word} = {friendly(b**k)}.")
    say.append(f"To the nearest {name}, {shape} {_n(result)}." if sign > 0 else f"To the nearest {name}, {symbol}{_expr.x(v)} is {_n(result)}.")
    say.append(f"The root is irrational: its decimal never ends or repeats{f'. Exactly, it is {simplest}' if simplest and simplest != f'{symbol}{_expr.x(size)}' else ''}.")
    return Outcome(result, say=say, math=[f"{symbol}{_expr.x(v)} ≈ {_expr.x(sign * close)}"], kind=f"{kind} root",
                   picture=_root_picture(number, result, k, rounded_root(size, k, Fraction(1, 1000)), low))


def _root_picture(number: Quantity, result: Quantity, k: int, at: Fraction, low: Fraction | None = None) -> dict:
    if low is None:
        return {"type": "square_side", "area": number.as_json(), "side": result.as_json(), "cube": k == 3}
    sign = -1 if number.value < 0 else 1
    ends = sorted((sign * low, sign * (low + 1)))
    return {"type": "number_line", "marks": [*(_mark(e, _x(e)) for e in ends),
                                             _mark(sign * at, ("√" if k == 2 else "∛") + _expr.x(number.value), dot=True)]}


def factors(number: Quantity, **_: object) -> Outcome:
    v = number.value
    if v.denominator != 1 or not 1 <= v <= 1_000_000:
        raise OperationError("Factors are for whole numbers from 1 to 1,000,000.")
    n = int(v)
    pairs = [(d, n // d) for d in range(1, iroot(n, 2) + 1) if n % d == 0]
    shown = ", ".join(f"{a} × {b}" for a, b in pairs[:12]) + (f" and {len(pairs) - 12} more" if len(pairs) > 12 else "")
    name = group_thousands(str(n))
    say = [f"Try every way to lay {name} square{'s' if n > 1 else ''} in a full rectangle: {shown}.",
           f"That is {len(pairs)} factor pair{'s' if len(pairs) != 1 else ''}."]
    primes = " × ".join(f"{p}^{e}" if e > 1 else str(p) for p, e in prime_factors(n).items())
    if n == 1:
        say.append("1 has only one factor, itself, so it isn't called prime.")
        math = ["1 = 1 × 1"]
    elif len(pairs) == 1:
        say.append(f"Only a single row works, so {name} is prime: nothing divides it but 1 and itself.")
        math = [f"{n} is prime"]
    else:
        say.append(f"More than one rectangle works, so {name} is not prime. Broken all the way down: {primes}.")
        math = [f"{n} = {primes}"]
    unit = _pairs_unit(len(pairs))
    return Outcome(Quantity(Fraction(len(pairs)), unit), say=say, math=math, kind="factors",
                   picture={"type": "rectangles", "number": str(n), "pairs": [[str(a), str(b)] for a, b in pairs[:12]], "prime": n > 1 and len(pairs) == 1})


def _pairs_unit(count: int):
    from .units import parse_unit
    return parse_unit("factor pair" if count == 1 else "factor pairs")


def decimal_form(number: Quantity, **_: object) -> Outcome:
    v = number.value
    if number.unit.dim not in ("none", "count") or number.unit.symbol == "%":
        raise OperationError("Give the fraction as a plain number, like 5/6.")
    top, bottom = abs(v.numerator), v.denominator
    whole, rest = divmod(top, bottom)
    sign = "−" if v < 0 else ""
    digits: list[int] = []
    seen: dict[int, int] = {}
    while rest and rest not in seen and len(digits) < 200:
        seen[rest] = len(digits)
        digit, rest = divmod(rest * 10, bottom)
        digits.append(digit)
    if rest and rest not in seen:
        raise OperationError("This decimal takes more than 200 digits to repeat, too many to show.")
    parts = " × ".join(f"{p}^{e}" if e > 1 else str(p) for p, e in prime_factors(bottom).items())
    fraction = _expr.f(v)
    say = [f"{fraction} means {sign}{top} ÷ {bottom}, so keep dividing."]
    text = "".join(map(str, digits))
    if not rest:
        shown = f"{sign}{whole}" + (f".{text}" if text else "")
        say.append(f"The division comes out even: {shown}. It ends." if digits else f"It divides evenly: {shown}.")
        if digits:
            say.append(f"You can tell in advance: in lowest terms the bottom is {bottom}{f' = {parts}' if parts != str(bottom) else ''}, made only of 2s and 5s, the numbers that build 10.")
        words = shown
        picture = {"ends": True, "steady": text, "repeats": ""}
    else:
        start = seen[rest]
        steady, loop = text[:start], text[start:]
        long = loop * max(2, -(-3 // len(loop)))
        if len(loop) <= 12:
            words = f"{sign}{whole}.{steady}{long}… (the {loop} {'repeats' if len(loop) == 1 else 'repeat'})"
        else:
            words = f"{sign}{whole}.{steady}{loop[:12]}… (a run of {len(loop)} digits repeats)"
        say.append(f"After {len(digits)} digit{'s' if len(digits) != 1 else ''} the remainder is {rest} again, so the same digits come round forever: {words}.")
        say.append(f"You can tell in advance: in lowest terms the bottom is {bottom}{f' = {parts}' if parts != str(bottom) else ''}, and it has something other than 2s and 5s in it.")
        picture = {"ends": False, "steady": steady, "repeats": loop}
    return Outcome(ShownResult(v, NONE, words), say=say, math=[f"{fraction} = {words.split(' (')[0]}"], kind="fraction to decimal",
                   picture={"type": "decimal_digits", "fraction": fraction, "whole": f"{sign}{whole}", **picture})


def distance(start: Quantity, end: Quantity, **_: object) -> Outcome:
    from .outcome import _same
    b = _same(start, end, "Both points must measure the same thing")
    gap = Quantity(abs(b.value - start.value), start.unit)
    lo, hi = sorted((start.value, b.value))
    if lo < 0 < hi:
        say = [f"The two are on opposite sides of 0: {show(-lo, start.unit)} from 0 on one side and {show(hi, start.unit)} on the other.",
               f"Going from one to the other crosses both: {_n(gap)}."]
        math = [f"{_x(-lo)} + {_x(hi)} = {_x(gap.value)}"]
    else:
        say = [f"From {show(lo, start.unit)} to {show(hi, start.unit)} is {_n(gap)}.", "A distance is never negative, whichever way you go."]
        math = [f"{_x(hi)} − {f'({_x(lo)})' if lo < 0 else _x(lo)} = {_x(gap.value)}"]
    return Outcome(gap, say=say, math=math, kind="distance on a number line",
                   picture={"type": "number_line", "marks": [_mark(start.value, _n(start), dot=True), _mark(b.value, _n(b), dot=True), _mark(Fraction(0), "0")],
                            "jump": gap.text()})


def compare(parts: list[Quantity], **_: object) -> Outcome:
    """Put numbers in order. Fractions are cut to the same bottom first, so their tops compare."""
    from .outcome import _same, worded
    if len(parts) < 2:
        raise OperationError("Give at least two numbers to compare.")
    first = parts[0]
    same = [_same(first, q, "Things being compared must measure the same thing") for q in parts]
    row = sorted(zip(same, parts), key=lambda pair: pair[0].value)
    fractions = any("/" in exact_text(q.value) for q in same)  # decimals that end stay decimals
    name = lambda q: _expr.f(q.value) if fractions and q.unit is NONE else _n(q)  # noqa: E731
    say = []
    if fractions:
        bottom = lcm(*(q.value.denominator for q in same))
        if bottom <= 10_000:
            say.append(f"Cut them all into the same size pieces, {bottom} to a whole: " + ", ".join(
                f"{name(q)} = {_expr.x(q.value * bottom)}/{bottom}" if q.value.denominator != bottom else name(q) for q, _p in row) + ".")
    if row[0][0].value < 0:
        say.append("On a number line, further left is less. Below 0, the bigger the size, the further left it is.")
    joined = name(row[0][1])
    for (a, _a), (b, pb) in zip(row, row[1:]):
        joined += (" = " if a.value == b.value else " < ") + name(pb)
    say.append("They are all equal." if row[0][0].value == row[-1][0].value else f"The least is {name(row[0][1])} and the greatest is {name(row[-1][1])}.")
    return Outcome(worded(joined), say=say, math=[joined], kind="putting in order",
                   picture={"type": "number_line", "marks": [*({**_mark(q.value, name(p), dot=True), "answer": True} for q, p in row), _mark(Fraction(0), "0")]})


OPERATIONS = {
    "compare": (compare, ("parts",), ()),
    "round_to": (round_to, ("number",), ("place",)),
    "estimate": (estimate, (), ("expr",)),
    "root": (root, ("number",), ("degree", "place")),
    "factors": (factors, ("number",), ()),
    "decimal_form": (decimal_form, ("number",), ()),
    "distance": (distance, ("start", "end"), ()),
}
