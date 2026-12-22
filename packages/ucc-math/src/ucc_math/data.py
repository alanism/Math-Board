"""Lists of numbers, chance, counting ways, and sharing in a ratio."""

from __future__ import annotations

from fractions import Fraction

from . import expressions as _expr
from .numbers import approx_text, friendly, parse_number
from .outcome import Outcome, OperationError, ShownResult, _n, _same, _x, choose
from .quantity import Quantity, show
from .units import NONE, parse_unit

_SUMMARY = {
    "": "mean", "mean": "mean", "average": "mean", "median": "median", "middle": "median", "range": "range",
    "iqr": "iqr", "interquartile range": "iqr", "mad": "mad", "mean absolute deviation": "mad",
    "q1": "q1", "first quartile": "q1", "lower quartile": "q1", "q3": "q3", "third quartile": "q3", "upper quartile": "q3",
}
_KIND = {"mean": "average (mean)", "median": "middle value (median)", "range": "range", "iqr": "spread of the middle half (IQR)",
         "mad": "typical distance from the average (MAD)", "q1": "first quartile", "q3": "third quartile"}


def _middle(xs: list[Fraction]) -> Fraction:
    n = len(xs)
    return xs[n // 2] if n % 2 else (xs[n // 2 - 1] + xs[n // 2]) / 2


def summary(parts: list[Quantity], find: str = "", **_: object) -> Outcome:
    """One number that describes a list. Quartiles leave the middle value out of both halves."""
    want = choose(find, _SUMMARY, "summary")
    first = parts[0]
    u = first.unit
    xs = [_same(first, q, "Every value must measure the same thing").value for q in parts]
    row = sorted(xs)
    n = len(xs)
    sh = lambda v: show(v, u)  # noqa: E731
    listed = ", ".join(_expr.x(v) for v in row)
    total = sum(xs, Fraction(0))
    mean = total / n
    adding = " + ".join(_expr.x(v) if v >= 0 else f"({_expr.x(v)})" for v in xs)
    marks: list[tuple[Fraction, str]] = []
    if want == "mean":
        value = mean
        say = [f"Pour everything together: {adding} = {_expr.x(total)}.", f"Share it equally between the {n}: {sh(mean)} each. That is the average."]
        math = [f"{_x(total)} ÷ {n} = {_x(mean)}"]
        marks = [(mean, "mean")]
    elif want == "mad":
        gaps = [abs(v - mean) for v in row]
        value = sum(gaps, Fraction(0)) / n
        say = [f"First find the average: {_expr.x(total)} ÷ {n} = {friendly(mean)}.",
               f"Then see how far each value is from it: {', '.join(friendly(g) for g in gaps)}.", f"The average of those distances is {sh(value)}."]
        math = [f"{_x(total)} ÷ {n} = {_x(mean)}", f"{_x(sum(gaps, Fraction(0)))} ÷ {n} = {_x(value)}"]
        marks = [(mean, "mean")]
    elif want == "range":
        value = row[-1] - row[0]
        say = [f"The greatest is {sh(row[-1])} and the least is {sh(row[0])}.", f"From end to end that is {sh(value)}."]
        math = [f"{_x(row[-1])} − {_wrap(row[0])} = {_x(value)}"]
        marks = [(row[0], "least"), (row[-1], "greatest")]
    else:
        mid = _middle(row)
        say = [f"Put them in order: {listed}."]
        where = f"the middle one of {n}" if n % 2 else f"halfway between the two in the middle, {_expr.x(row[n // 2 - 1])} and {_expr.x(row[n // 2])}"
        if want == "median":
            value = mid
            say.append(f"The median is {where}: {sh(mid)}. Half the values are on each side.")
            math = [f"median = {_x(mid)}"]
            marks = [(mid, "median")]
        else:
            if n < 2:
                raise OperationError("Quartiles need at least 2 values.")
            low, high = _middle(row[: n // 2]), _middle(row[(n + 1) // 2:])
            say.append(f"The median, {where}, is {sh(mid)}. It cuts the list into a lower half and an upper half.")
            say.append(f"The middle of the lower half is {sh(low)} (the first quartile), and the middle of the upper half is {sh(high)} (the third quartile).")
            marks = [(low, "Q1"), (mid, "median"), (high, "Q3")]
            value = {"iqr": high - low, "q1": low, "q3": high}[want]
            if want == "iqr":
                say.append(f"The middle half of the values stretches from {sh(low)} to {sh(high)}: {sh(value)}.")
            math = [f"{_x(high)} − {_wrap(low)} = {_x(value)}" if want == "iqr" else f"{want.upper()} = {_x(value)}"]
    return Outcome(Quantity(value, u), say=say, math=math, kind=_KIND[want],
                   picture={"type": "dots", "values": [approx_text(v, 6) for v in row], "low": sh(row[0]), "high": sh(row[-1]), "find": want,
                            "marks": [{"value": approx_text(v, 6), "label": f"{name} {sh(v)}", "answer": name.lower() == want} for v, name in marks]})


def _wrap(v: Fraction) -> str:
    return _x(v) if v >= 0 else f"({_x(v)})"


def probability(ways: Quantity, total: Quantity, **_: object) -> Outcome:
    if total.value <= 0:
        raise OperationError("There must be at least one thing that can happen.")
    t = _same(ways, total, "Both must count the same kind of thing")
    if not 0 <= ways.value <= t.value:
        raise OperationError("The ways it can happen can't be more than everything that can happen.")
    p = ways.value / t.value
    frac = _expr.f(p)
    pct = friendly(p * 100) if (p * 100_000).denominator == 1 else f"about {approx_text(p * 100, 1)}"
    raw = f"{_expr.x(ways.value)}/{_expr.x(t.value)}"
    say = [f"{friendly(ways.value)} out of {friendly(t.value)} is {raw}{f', which is {frac}' if raw != frac else ''}."]
    if 0 < p < 1:
        words = f"{frac} ({pct}%)"
        say.append(f"As a decimal that is {approx_text(p) if (p * 1000).denominator == 1 else 'about ' + approx_text(p)}. In 100 tries you'd expect it about {approx_text(p * 100, 0)} times, though luck moves it around.")
    else:
        words = "1 (it always happens)" if p else "0 (it never happens)"
    return Outcome(ShownResult(p, NONE, words), say=say, math=[f"{_x(ways.value)} ÷ {_x(t.value)} = {_x(p)}"], kind="chance",
                   picture={"type": "part_of_whole", "whole": t.as_json(), "part": ways.as_json(), "percent": approx_text(p * 100, 4), "ask": "percent"})


def outcomes(parts: list[Quantity], sum: str = "", **_: object) -> Outcome:  # noqa: A002 (the param's plain name)
    """How many ways: one choice from each group, or dice that add to a total."""
    sizes = []
    for q in parts:
        if q.value.denominator != 1 or not 1 <= q.value <= 10_000 or q.unit.dim not in ("count", "none"):
            raise OperationError("Each group needs a whole number of choices.")
        sizes.append(int(q.value))
    every = 1
    for s in sizes:
        every *= s
        if every > 10**12:
            raise OperationError("That's too many ways to show.")
    product = " × ".join(map(str, sizes))
    picture = {"type": "outcomes", "sizes": [str(s) for s in sizes]}
    if not sum:
        say = [f"Every choice from one group can go with every choice from the next: {product} = {every:,}." if len(sizes) > 1 else f"There {'is' if every == 1 else 'are'} {every:,}."]
        return Outcome(Quantity(Fraction(every), _ways(every)), say=say, math=[f"{product} = {every}"], kind="counting the ways", picture=picture)
    target = parse_number(sum)
    if target.denominator != 1:
        raise OperationError("The total should be a whole number.")
    if len(sizes) < 2 or max(sizes) > 100 or len(sizes) > 8:
        raise OperationError("Totals work for 2 to 8 dice (or spinners numbered 1, 2, 3, …) with up to 100 sides.")
    goal = int(target)
    counts = {0: 1}
    for s in sizes:
        nxt: dict[int, int] = {}
        for t, c in counts.items():
            for face in range(1, s + 1):
                nxt[t + face] = nxt.get(t + face, 0) + c
        counts = nxt
    hits = counts.get(goal, 0)
    say = [f"One after the other, there are {product} = {every:,} different ways to land."]
    if len(sizes) == 2:
        pairs = [(a, goal - a) for a in range(1, sizes[0] + 1) if 1 <= goal - a <= sizes[1]]
        if pairs:
            say.append(f"The ones that add to {goal}: " + ", ".join(f"{a} + {b}" for a, b in pairs[:12]) + (f" and {len(pairs) - 12} more." if len(pairs) > 12 else "."))
            if any(a != b for a, b in pairs):
                say.append("The order counts, because the first one and the second one are different.")
        picture["sum"] = str(goal)
    say.append(f"That is {hits:,} of the {every:,}." if hits else f"None of them add to {goal}.")
    return Outcome(Quantity(Fraction(hits), _ways(hits)), say=say, math=[f"{hits} of {every} ways add to {goal}"], kind="counting the ways", picture=picture)


def _ways(count: int):
    return parse_unit("way" if count == 1 else "ways")


def ratio_share(total: Quantity, this: Quantity, rest: Quantity, **_: object) -> Outcome:
    """Split a total in the ratio this : rest, and give this side's share."""
    r = _same(this, rest, "Both sides of the ratio must be the same kind of thing") if this.unit.dim != "count" else rest
    if this.value < 0 or r.value < 0 or this.value + r.value == 0:
        raise OperationError("A ratio needs numbers above 0, like 6 to 5.")
    pieces = this.value + r.value
    one = Quantity(total.value / pieces, total.unit)
    mine = Quantity(one.value * this.value, total.unit)
    other = Quantity(total.value - mine.value, total.unit)
    return Outcome(
        mine,
        say=[f"{friendly(this.value)} to {friendly(r.value)} means cutting the whole into {friendly(this.value)} + {friendly(r.value)} = {friendly(pieces)} equal pieces.",
             f"Each piece is {_n(one)}.", f"{friendly(this.value)} of them is {_n(mine)}, leaving {_n(other)} for the other side."],
        math=[f"{_x(total.value)} ÷ {_x(pieces)} = {_x(one.value)}", f"{_x(one.value)} × {_x(this.value)} = {_x(mine.value)}"],
        kind="sharing in a ratio",
        picture={"type": "ratio_bar", "total": total.as_json(), "this": this.as_json(), "rest": r.as_json(), "mine": mine.as_json()},
    )


OPERATIONS = {
    "summary": (summary, ("parts",), ("find",)),
    "probability": (probability, ("ways", "total"), ()),
    "outcomes": (outcomes, ("parts",), ("sum",)),
    "ratio_share": (ratio_share, ("total", "this", "rest"), ()),
}
