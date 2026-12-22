"""Patterns and lines: sequences, growth, where a line crosses, equations combined, rules checked."""

from __future__ import annotations

import re
from fractions import Fraction

from . import expressions as _expr
from .algebra import Poly, _add, _guarded, _letters, _mul, _num_for, _poly, poly_text
from .expressions import ExpressionError, parse
from .numbers import approx_text, exact_text, friendly, parse_number
from .outcome import Outcome, OperationError, _n, _same, _x, choose, worded
from .quantity import Quantity, show
from .relations import _paren, _whole
from .units import NONE, by_symbol

# ---- sequences -----------------------------------------------------------------------------------------
_SEQ = {"": "step", "step": "step", "difference": "step", "common difference": "step", "ratio": "step", "common ratio": "step", "term": "term", "value": "term",
        "place": "place", "which": "place", "number": "place", "next": "next"}


def sequence(parts: list[Quantity], find: str = "", at: str = "", **_: object) -> Outcome:
    """A list that grows by the same step, or by the same multiplier, each time."""
    want = choose(find, _SEQ, "thing to find")
    if len(parts) < 2:
        raise OperationError("Give at least the first two terms.")
    u = parts[0].unit
    vs = [_same(parts[0], q, "Every term must measure the same thing").value for q in parts]
    gaps = {b - a for a, b in zip(vs, vs[1:])}
    ratios = {b / a for a, b in zip(vs, vs[1:])} if all(vs[:-1]) else set()
    adds = len(gaps) == 1
    if not adds and len(ratios) != 1:
        raise OperationError("These don't grow by the same amount, or by the same multiplier, each time.")
    d = gaps.pop() if adds else ratios.pop()
    s = lambda v: show(v, u)  # noqa: E731
    if adds:
        say = [f"Take each term from the next one: {_expr.x(vs[1])} − {_paren(vs[0])} = {_expr.x(d)}." + (" It is the same every time." if len(vs) > 2 else " With only two terms, this takes it that the step stays the same.")]
    else:
        say = [f"Divide each term by the one before: {_expr.x(vs[1])} ÷ {_paren(vs[0])} = {_expr.x(d)}. It is the same every time, so each term is {_expr.x(d)} times the last."]
    first, sign = vs[0], "+" if adds else "×"
    if want == "step":
        result, math = Quantity(d, u if adds else NONE), [f"{_x(vs[1])} {'−' if adds else '÷'} {_paren(vs[0])} = {_x(d)}"]
    elif want == "next":
        v = vs[-1] + d if adds else _expr._check(vs[-1] * d)
        result, math = Quantity(v, u), [f"{_x(vs[-1])} {sign} {_paren(d)} = {_x(v)}"]
        say.append(f"Do it once more: {_expr.x(vs[-1])} {sign} {_paren(d)} = {s(v)}.")
    elif want == "term":
        n = parse_number(at)
        if n.denominator != 1 or not 1 <= n <= (10**6 if adds else 200):
            raise OperationError("Say which term, like 12.")
        k = int(n) - 1
        try:
            v = first + d * k if adds else _expr._check(first * d**k)
        except ExpressionError as err:
            raise OperationError(str(err)) from None
        result = Quantity(v, u)
        say.append(f"Getting from term 1 to term {int(n)} takes {k} step{'' if k == 1 else 's'}, one fewer than {int(n)}. "
                   + (f"Start at {_expr.x(first)} and add {_paren(d)} {k} times: {s(v)}." if adds else f"Start at {_expr.x(first)} and multiply by {_expr.x(d)} {k} times: {s(v)}."))
        math = [f"{_x(first)} + {k} × {_paren(d)} = {_x(v)}" if adds else f"{_x(first)} × {_paren(d)}^{k} = {_x(v)}"]
    else:
        goal = parse_number(at)
        if adds:
            if d == 0:
                raise OperationError("This list never changes, so there's no single place to find.")
            k = (goal - first) / d
            if k < 0 or k.denominator != 1:
                raise OperationError(f"{_expr.x(goal)} isn't in this list: it falls between two terms or before the first.")
            say.append(f"From {_expr.x(first)} to {_expr.x(goal)} is {_expr.x(goal - first)}. That is {_expr.x(k)} steps of {_expr.x(d)}.")
        else:
            k, v = Fraction(0), first
            while v != goal and k < 200:
                v, k = v * d, k + 1
            if v != goal:
                raise OperationError(f"{_expr.x(goal)} isn't in this list.")
            say.append(f"Keep multiplying by {_expr.x(d)} from {_expr.x(first)}: it takes {_expr.x(k)} steps to reach {_expr.x(goal)}.")
        result = Quantity(k + 1, NONE)
        say.append(f"Term 1 is the start, before any steps, so {_expr.x(goal)} is term {_expr.x(k + 1)}.")
        math = [f"({_x(goal)} − {_paren(first)}) ÷ {_paren(d)} + 1 = {_x(k + 1)}" if adds else f"steps + 1 = {_x(k + 1)}"]
    return Outcome(result, say=say, math=math, kind=f"a list that {'adds' if adds else 'multiplies'} each time",
                   picture={"type": "sequence", "terms": [_expr.x(v) for v in vs[:8]], "step": f"{'+' if d >= 0 else '−'}{_expr.x(abs(d))}" if adds else f"×{_expr.x(d)}", "find": want, "at": at.strip().replace("-", "−"), "result": _n(result)})


_GROW = {"": "multiplier", "multiplier": "multiplier", "factor": "multiplier", "growth factor": "multiplier", "percent": "percent", "rate": "percent", "percent change": "percent"}


def growth(rate: Quantity, find: str = "", **_: object) -> Outcome:
    """Between a percent change each time and the number that multiplies: +7% ↔ × 1.07, −45% ↔ × 0.55."""
    want = choose(find, _GROW, "thing to find")
    if rate.unit.dim != "none":
        raise OperationError("Give a percent, like 7% or −45%, or the multiplier, like 1.07.")
    if want == "multiplier":
        p = rate.value
        m = 1 + p / 100
        if m < 0:
            raise OperationError("It can't lose more than 100%.")
        words = f"keeps its 100% and gains {friendly(p)}% more" if p >= 0 else f"loses {friendly(-p)}% of its 100%"
        say = [f"Each time, the amount {words}. That is {friendly(100 + p)}% of what it was.", f"{friendly(100 + p)}% as a multiplier is {_expr.x(m)}, so multiply by {_expr.x(m)} every time.",
               "Multiplying each time curves; adding the same amount each time would be a straight line."]
        result, math = Quantity(m, NONE), [f"1 {'+' if p >= 0 else '−'} {_x(abs(p) / 100)} = {_x(m)}"]
    else:
        m = rate.value / 100 if rate.unit.symbol == "%" else rate.value
        if m < 0:
            raise OperationError("The multiplier can't be less than 0.")
        p = (m - 1) * 100
        way = "gains" if p > 0 else "loses"
        say = [f"Multiplying by {_expr.x(m)} leaves {friendly(m * 100)}% of the amount.",
               f"100% is what was there already, so each time it {way} {friendly(abs(p))}%." if p else "That is exactly what was there already, so it doesn't change."]
        result, math = Quantity(abs(p), by_symbol("%")), [f"{_x(m)} × 100 = {_x(m * 100)}", f"{_x(m * 100)} − 100 = {_x(p)}" if p >= 0 else f"100 − {_x(m * 100)} = {_x(-p)}"]
    return Outcome(result, say=say, math=math, kind="growing by a percent",
                   picture={"type": "growth", "multiplier": _expr.x(m), "percent": exact_text(m * 100), "change": f"{'+' if p >= 0 else '−'}{friendly(abs(p))}%", "find": want})


def repeat_factor(factor: Quantity, times: Quantity, **_: object) -> Outcome:
    """The same multiplier used several times over, as one multiplier: × 3, twice, is × 9."""
    n = _whole(times, "number of times", 60)
    k = factor.value / 100 if factor.unit.symbol == "%" else factor.value
    if factor.unit.dim not in ("none", "count") or n < 1:
        raise OperationError("Give a plain number to multiply by, and how many times, at least 1.")
    chain = [Fraction(1)]
    try:
        for _ in range(n):
            chain.append(_expr._check(chain[-1] * k))
    except ExpressionError as err:
        raise OperationError(str(err)) from None
    v = chain[-1]
    say = [f"Multiplying by {_paren(k)}, {n} time{'' if n == 1 else 's'} over, is one multiplication: " + (" × ".join([_paren(k)] * n) if n <= 6 else f"{_paren(k)} × {_paren(k)} × … ({n} of them)") + f" = {_expr.x(v)}.",
           f"So every {n} step{'' if n == 1 else 's'} the amount is multiplied by {_expr.x(v)}, not by {_expr.x(k)} + {_expr.x(k)} or {n} × {_expr.x(k)}." if n > 1 and v != k * n else f"So the amount is multiplied by {_expr.x(v)}."]
    return Outcome(Quantity(v, NONE), say=say, math=[f"{_paren(k)}^{n} = {_x(v)}"], kind="multiplying again and again",
                   picture={"type": "sequence", "terms": [_expr.x(c) for c in chain[:5]], "step": f"×{_expr.x(k)}", "find": "all", "at": "", "result": f"×{_expr.x(v)}"})


# ---- lines ------------------------------------------------------------------------------------------------
_TURN = {"": "same", "same": "same", "parallel": "same", "perpendicular": "square", "at right angles": "square"}
_FIND = {"": "start", "start": "start", "intercept": "start", "y intercept": "start", "slope": "slope"}


def _rule(m: Fraction, b: Fraction) -> str:
    x = "" if m == 0 else "x" if m == 1 else "−x" if m == -1 else f"({_expr.x(m)})x" if "/" in _x(m) else f"{_expr.x(m)}x"
    tail = "" if b == 0 and x else _expr.x(b) if not x else f" {'−' if b < 0 else '+'} {_expr.x(abs(b))}"
    return f"y = {x}{tail}"


def _dot(v: Fraction) -> str:
    return approx_text(v, 6)


def _curve(m: Fraction, b: Fraction, lo: Fraction, hi: Fraction, label: str = "") -> dict:
    return {"points": [[_dot(v), _dot(m * v + b)] for v in (lo, hi)], **({"label": label} if label else {})}


def _plain(*qs: Quantity) -> None:
    if any(q.unit.dim not in ("none", "count") for q in qs):
        raise OperationError("A line on a graph needs plain numbers here.")


def line_through(slope: Quantity, x: Quantity, y: Quantity, direction: str = "", find: str = "", **_: object) -> Outcome:
    """The line through a point that runs parallel, or at right angles, to one with a known slope."""
    _plain(slope, x, y)
    turn, want = choose(direction, _TURN, "direction"), choose(find, _FIND, "thing to find")
    m = slope.value
    if turn == "square":
        if m == 0:
            raise OperationError("A line at right angles to a flat one goes straight up, so it has no slope.")
        k = -1 / m
        say = [f"Turn a line a quarter turn and its across and its up swap, with one of them changing sign. So the slope {_expr.x(m)} becomes −1 ÷ {_paren(m)} = {_expr.x(k)}.",
               f"Check: the two slopes multiply to {_expr.x(m * k)}."]
        math = [f"−1 ÷ {_paren(m)} = {_x(k)}"]
    else:
        k = m
        say = [f"Parallel lines climb at the same rate, so this one has the same slope, {_expr.x(k)}."]
        math = [f"slope = {_x(k)}"]
    b = y.value - k * x.value
    if want == "start":
        say.append(f"It goes through ({_expr.x(x.value)}, {_expr.x(y.value)}). At x = {_expr.x(x.value)} the slope accounts for {_expr.x(k)} × {_paren(x.value)} = {_expr.x(k * x.value)}, so it starts at {_expr.x(y.value)} − {_paren(k * x.value)} = {_expr.x(b)}.")
        math += [f"{_x(y.value)} − {_paren(k)} × {_paren(x.value)} = {_x(b)}", _rule(k, b)]
    lo, hi = min(x.value, Fraction(0)) - 3, max(x.value, Fraction(0)) + 3
    points = [{"x": _dot(x.value), "y": _dot(y.value), "label": f"({_expr.x(x.value)}, {_expr.x(y.value)})"}]
    if want == "start" and x.value:
        points.append({"x": "0", "y": _dot(b), "label": f"(0, {_expr.x(b)})", "answer": True})
    return Outcome(Quantity(b if want == "start" else k, NONE), say=say, math=math, kind="a line at right angles" if turn == "square" else "a parallel line",
                   picture={"type": "graph", "curves": [_curve(k, b, lo, hi)], "points": points, "equal": turn == "square"})


def line_zero(slope: Quantity, start: Quantity, **_: object) -> Outcome:
    """Where a straight line reaches 0: the x-intercept, or when an amount runs out."""
    m, b = slope.value, start.value
    if slope.unit.dim not in ("none", "count", "rate"):
        raise OperationError("The slope should be a plain number, or an amount per one.")
    if m == 0:
        raise OperationError("A flat line never reaches 0, unless it is there all along.")
    v = -b / m
    say = [f"The line starts at {_n(start)} when x is 0 and goes {'up' if m > 0 else 'down'} {_expr.x(abs(m))} for every 1 across.",
           f"To get from {_expr.x(b)} to 0 it has to change by {_expr.x(-b)}. {_expr.x(-b)} ÷ {_paren(m)} = {_expr.x(v)}, so it reaches 0 at x = {_expr.x(v)}.",
           f"Check: {_paren(m)} × {_paren(v)} {'−' if b < 0 else '+'} {_expr.x(abs(b))} = 0."]
    if b == 0:
        say = ["The line starts at 0 when x is 0, so that is where it crosses: x = 0."]
    lo, hi = min(v, Fraction(0)) - 1, max(v, Fraction(0)) + 1
    return Outcome(Quantity(v, NONE), say=say, math=[f"0 = {_rule(m, b)[4:]}", f"x = {_x(v)}"], kind="where a line reaches 0",
                   picture={"type": "graph", "curves": [_curve(m, b, lo, hi)], "points": [*([{"x": "0", "y": _dot(b), "label": f"(0, {_expr.x(b)})"}] if b else []), {"x": _dot(v), "y": "0", "label": f"({_expr.x(v)}, 0)", "answer": True}]})


# ---- equations and rules --------------------------------------------------------------------------------------
@_guarded
def combine_equations(equation: str = "", multiply: str = "1", pick: str = "", **_: object) -> Outcome:
    """Add a multiple of the first equation to the second, as elimination does."""
    parts = [p.strip() for p in equation.split(";") if p.strip()]
    if len(parts) != 2 or any(p.count("=") != 1 for p in parts):
        raise ExpressionError("Write two equations with ; between them, like 2x + 3y = 5; x − y = 1.")
    k, num = parse_number(multiply or "1"), _num_for(equation + multiply)
    sides = []
    for p in parts:
        l, r = (_poly(parse(t, True)) for t in p.split("="))
        gap = _add(l, r, -1)
        plain = gap.pop((), Fraction(0))
        sides.append((gap, -plain))
    (one, r1), (two, r2) = sides
    letters = _letters(_add(one, two)) or _letters(one)
    letters = sorted({*_letters(one), *_letters(two)})
    if pick and pick not in letters:
        raise ExpressionError(f"\"{pick}\" isn't one of the letters {' and '.join(letters)}.")
    scaled, new = _mul({(): k}, one), _add(two, _mul({(): k}, one))
    eq = lambda p, r: f"{poly_text(p, num)} = {num(r)}"  # noqa: E731
    say = [f"Multiply every piece of the first equation by {num(k)}: {eq(scaled, r1 * k)}.", f"Add that to the second equation, matching piece with piece: {eq(new, r2 + r1 * k)}.",
           "Both sides grew by the same amount, so the new pair has the same solution as the old one."]
    gone = [v for v in letters if ((v, 1),) not in new]
    if gone:
        say.append(f"The {' and '.join(gone)} cancelled out." if len(gone) < len(letters) else "Every letter cancelled out.")
    result: Quantity = worded(eq(new, r2 + r1 * k))
    if pick:
        a, b = one.get(((pick, 1),), Fraction(0)), two.get(((pick, 1),), Fraction(0))
        result = Quantity(b + k * a, NONE)
        say.insert(2, f"The {pick} pieces: {_expr.x(b)} + {_paren(k)} × {_paren(a)} = {_expr.x(b + k * a)}.")
    return Outcome(result, say=say, math=[eq(scaled, r1 * k), eq(two, r2), eq(new, r2 + r1 * k)], kind="combining two equations",
                   picture={"type": "stack", "rows": [{"text": eq(scaled, r1 * k), "note": f"the first × {num(k)}"}, {"text": eq(two, r2), "note": "the second"}], "total": eq(new, r2 + r1 * k)})


_SIGN_WORDS = {"<": "less than", ">": "more than", "≤": "at most", "≥": "at least", "=": "equal to"}
_HOLDS = {"<": lambda a, b: a < b, ">": lambda a, b: a > b, "≤": lambda a, b: a <= b, "≥": lambda a, b: a >= b, "=": lambda a, b: a == b}


@_guarded
def check_rules(rules: str = "", options: str = "", **_: object) -> Outcome:
    """Which choice fits every rule. Choices are points like (7, 4) or x = 7, y = 4."""
    tests: list[tuple[str, str, Poly, Poly]] = []
    for raw in (r.strip() for r in rules.split(";") if r.strip()):
        text = raw.replace("<=", "≤").replace(">=", "≥")
        if m := re.fullmatch(r"([A-Za-z])(?: is)? whole", text):
            tests.append((f"{m[1]} is a whole number", "whole", {((m[1], 1),): Fraction(1)}, {}))
            continue
        found = re.findall("[<>≤≥=]", text)
        if len(found) != 1:
            raise ExpressionError(f"\"{raw}\" needs one sign, like x + y ≤ 10, or say x whole.")
        l, r = (_poly(parse(t, True)) for t in text.split(found[0]))
        tests.append((text, found[0], l, r))
    if not 1 <= len(tests) <= 8:
        raise ExpressionError("Give 1 to 8 rules with ; between them.")
    letters = sorted({v for _t, _s, l, r in tests for v in (*_letters(l), *_letters(r))})
    choices = []
    for raw in (o.strip() for o in options.split(";") if o.strip()):
        if m := re.fullmatch(r"\(?([^=()]+)\)?", raw):
            nums = [parse_number(v) for v in m[1].split(",")]
            names = letters if len(nums) == len(letters) else ["x", "y", "z"][: len(nums)]
            choices.append(dict(zip(names, nums)))
        else:
            pairs = [re.fullmatch(r"\s*([A-Za-z])\s*=\s*([^=]+)", p) for p in raw.strip("()").split(",")]
            if not all(pairs):
                raise ExpressionError(f"I can't read the choice \"{raw}\". Write it like (7, 4) or x = 7, y = 4.")
            choices.append({p[1]: parse_number(p[2]) for p in pairs})  # type: ignore[index]
    if not 1 <= len(choices) <= 8:
        raise ExpressionError("Give 1 to 8 choices with ; between them, like (7, 4); (2, 9).")

    def at(p: Poly, c: dict[str, Fraction]) -> Fraction:
        total = Fraction(0)
        for t, n in p.items():
            for v, e in t:
                if v not in c:
                    raise ExpressionError(f"There's no number for {v} in one of the choices.")
                n *= c[v] ** e
            total += n
        return total

    say, rows, fits = [], [], []
    for i, c in enumerate(choices, 1):
        name = "(" + ", ".join(_expr.x(v) for v in c.values()) + ")"
        who = f"Choice {i}, {name}," if len(choices) > 1 else name
        bad = None
        for text, sign, l, r in tests:
            a = at(l, c)
            ok = a.denominator == 1 if sign == "whole" else _HOLDS[sign](a, at(r, c))
            if not ok:
                bad = f"{text} fails: {_expr.x(a)} isn't whole" if sign == "whole" else f"{text} fails: {_expr.x(a)} isn't {_SIGN_WORDS[sign]} {_expr.x(at(r, c))}"
                break
        rows.append({"text": f"{i}) {name}" if len(choices) > 1 else name, "good": bad is None})
        if bad:
            say.append(f"{who} doesn't fit: {bad}.")
        else:
            fits.append(i)
            shown = [f"{_expr.x(at(l, c))} is {_SIGN_WORDS[s]} {_expr.x(at(r, c))}" for t, s, l, r in tests if s != "whole"]
            say.append(f"{who} fits every rule" + (f": {'; '.join(shown)}." if shown else "."))
    if len(choices) == 1:
        result: Quantity = worded("fits every rule" if fits else "doesn't fit")
    elif len(fits) == 1:
        result = Quantity(Fraction(fits[0]), NONE)
        say.append(f"Only choice {fits[0]} fits them all.")
    else:
        result = worded(f"choices {', '.join(map(str, fits))}" if fits else "none of them fit")
    return Outcome(result, say=say, math=[t for t, *_ in tests], kind="checking against the rules", picture={"type": "checks", "rows": rows, "rules": [t for t, *_ in tests]})


OPERATIONS = {
    "sequence": (sequence, ("parts",), ("find", "at")),
    "growth": (growth, ("rate",), ("find",)),
    "repeat_factor": (repeat_factor, ("factor", "times"), ()),
    "line_through": (line_through, ("slope", "x", "y"), ("direction", "find")),
    "line_zero": (line_zero, ("slope", "start"), ()),
    "combine_equations": (combine_equations, (), ("equation", "multiply", "pick")),
    "check_rules": (check_rules, (), ("rules", "options")),
}
