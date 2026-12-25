"""Lists of numbers, chance, counting ways, and sharing in a ratio."""

from __future__ import annotations

from fractions import Fraction

from . import expressions as _expr
from .numbers import approx_text, exact_text, friendly, parse_number
from .outcome import Outcome, OperationError, ShownResult, _n, _same, _x, choose, worded
from .quantity import Quantity, show
from .units import NONE, parse_unit

_SUMMARY = {
    "": "mean", "mean": "mean", "average": "mean", "median": "median", "middle": "median", "range": "range",
    "iqr": "iqr", "interquartile range": "iqr", "mad": "mad", "mean absolute deviation": "mad",
    "q1": "q1", "first quartile": "q1", "lower quartile": "q1", "q3": "q3", "third quartile": "q3", "upper quartile": "q3",
    "mode": "mode", "most often": "mode", "most common": "mode", "greatest": "greatest", "maximum": "greatest", "highest": "greatest", "least": "least", "minimum": "least", "lowest": "least",
}
_KIND = {"mean": "average (mean)", "median": "middle value (median)", "range": "range", "iqr": "spread of the middle half (IQR)",
         "mad": "typical distance from the average (MAD)", "q1": "first quartile", "q3": "third quartile", "mode": "the most common value (mode)", "greatest": "greatest value", "least": "least value"}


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
    elif want in ("greatest", "least"):
        value = row[-1] if want == "greatest" else row[0]
        say = [f"Go through them all and keep the {'highest' if want == 'greatest' else 'lowest'} one so far: {sh(value)}."]
        math = [f"{want} = {_x(value)}"]
        marks = [(value, want)]
    elif want == "mode":
        most = max(row.count(v) for v in row)
        tops = sorted({v for v in row if row.count(v) == most})
        if len(tops) > 1:
            raise OperationError("Every value comes up equally often, so there is no mode." if len(tops) == len(set(row)) else f"{', '.join(sh(v) for v in tops)} tie for most often, so there isn't one mode.")
        value = tops[0]
        say = [f"Count how often each value comes up. {sh(value)} comes up {most} times, more than any other: on a dot plot it is the tallest stack."]
        math = [f"mode = {_x(value)}"]
        marks = [(value, "mode")]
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


def typical(parts: list[Quantity], **_: object) -> Outcome:
    """The middle value, with the average beside it, so one value far from the rest can't mislead."""
    if len(parts) < 3:
        raise OperationError("A usual value needs at least 3 values to look at.")
    first = parts[0]
    u = first.unit
    row = sorted(_same(first, q, "Every value must measure the same thing").value for q in parts)
    n = len(row)
    sh = lambda v: show(v, u)  # noqa: E731
    mid, total = _middle(row), sum(row, Fraction(0))
    mean = total / n
    where = f"the middle one of {n}" if n % 2 else "halfway between the two in the middle"
    say = [f"Put them in order: {', '.join(_expr.x(v) for v in row)}.", f"The middle value (the median) is {where}: {sh(mid)}. Half the values are on each side.",
           f"The average (the mean) shares everything equally: {_expr.x(total)} ÷ {n} = {sh(mean)}."]
    pulled = far_text = ""
    if mean == mid:
        say.append("The two agree, so nothing is pulling the average to one side.")
    else:
        far, pulled = (row[-1], "up") if mean > mid else (row[0], "down")
        far_text = sh(far)
        rest = (total - far) / (n - 1)
        side = sum(1 for v in row if (v < mean if pulled == "up" else v > mean))
        say.append(f"{side} of the {n} values are {'below' if pulled == 'up' else 'above'} that average. The {'high' if pulled == 'up' else 'low'} end pulls it {pulled}: without the {sh(far)}, the average of the others is {sh(rest)}.")
    below, above = sum(1 for v in row if v < mid), sum(1 for v in row if v > mid)
    level = n - below - above
    return Outcome(Quantity(mid, u), say=say, math=[f"median = {_x(mid)}", f"{_x(total)} ÷ {n} = {_x(mean)}"], kind="a usual value (median, beside the average)",
                   picture={"type": "dots", "values": [approx_text(v, 6) for v in row], "low": sh(row[0]), "high": sh(row[-1]), "find": "median",
                            "marks": [{"value": approx_text(mid, 6), "label": f"median {sh(mid)}", "answer": True},
                                      {"value": approx_text(mean, 6), "label": f"average {sh(mean)}", "answer": True, "quiet": True}],
                            "ask": "which value has as many dots below it as above it?",
                            "found": f"the {far_text} pulls the average {pulled}, away from the rest" if pulled else "the median and the average agree"},
                   check=f"Count from {sh(mid)}: {below} below it, {above} above it" + (f", {level} exactly on it." if level else "."))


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


# ---- two groups --------------------------------------------------------------------------------
_EITHER = {"": "either", "either": "either", "or": "either", "union": "either", "only first": "first", "first only": "first", "only second": "second", "second only": "second", "exactly one": "one", "one": "one"}


def two_groups(first: Quantity, second: Quantity, both: Quantity, find: str = "", **_: object) -> Outcome:
    """People in one group, the other, or both: nobody counted twice."""
    want = choose(find, _EITHER, "part of the two groups")
    b, c = (_same(first, q, "All three must count the same kind of thing") for q in (second, both))
    if not 0 <= c.value <= min(first.value, b.value):
        raise OperationError("Those in both can't be more than either group.")
    u = first.unit
    one, two = first.value - c.value, b.value - c.value
    s = lambda v: show(v, u)  # noqa: E731
    say = [f"The {s(c.value)} in both are counted once in the first group and again in the second."]
    if want == "either":
        v = first.value + b.value - c.value
        say.append(f"{s(first.value)} and {s(b.value)} make {s(first.value + b.value)}, but that counts them twice. Take them off once: {s(v)}.")
        math = [f"{_x(first.value)} + {_x(b.value)} − {_x(c.value)} = {_x(v)}"]
    elif want == "one":
        v = one + two
        say.append(f"Without them, {s(one)} are only in the first and {s(two)} only in the second: {s(v)} in exactly one.")
        math = [f"{_x(one)} + {_x(two)} = {_x(v)}"]
    else:
        whole, v = (first.value, one) if want == "first" else (b.value, two)
        say.append(f"Of the {s(whole)} in the {want} group, take away the {s(c.value)} who are in both: {s(v)} are in that group only.")
        math = [f"{_x(whole)} − {_x(c.value)} = {_x(v)}"]
    return Outcome(Quantity(v, u), say=say, math=math, kind="two overlapping groups",
                   picture={"type": "overlap", "first": _x(one), "both": _x(c.value), "second": _x(two), "totals": [_n(first), _n(b)], "find": want, "result": s(v)})


def independent(first: Quantity, second: Quantity, both: Quantity, **_: object) -> Outcome:
    """Does one event change the chance of the other? Compare "both" with the two chances multiplied."""
    ps = []
    for q in (first, second, both):
        p = q.value / 100 if q.unit.symbol == "%" else q.value
        if q.unit.dim != "none" or not 0 <= p <= 1:
            raise OperationError("Give all three as chances, like 35%, 0.35 or 7/20.")
        ps.append(p)
    a, b, c = ps
    if c > min(a, b):
        raise OperationError("Both happening can't be more likely than either one alone.")
    want, same = a * b, a * b == c
    pc = lambda p: f"{friendly(p * 100)}%"  # noqa: E731
    say = [f"If neither one affects the other, both happen in {pc(a)} of {pc(b)}: {_x(a)} × {_x(b)} = {_x(want)}, which is {pc(want)}.",
           f"The chance of both really is {pc(c)}, " + ("exactly that, so they are independent." if same else f"{'more' if c > want else 'less'} than that, so they are not independent: one makes the other {'more' if c > want else 'less'} likely.")]
    return Outcome(worded("independent" if same else "not independent"), say=say, math=[f"{_x(a)} × {_x(b)} = {_x(want)}", f"{_x(want)} {'=' if same else '≠'} {_x(c)}"], kind="are they independent?",
                   picture={"type": "chance_square", "first": exact_text(a), "second": exact_text(b), "labels": [pc(a), pc(b)], "want": pc(want), "both": pc(c), "same": same})


def groups_apart(first: Quantity, second: Quantity, spread: Quantity, **_: object) -> Outcome:
    """How far apart two centers are, measured in lengths of the spread."""
    b, s = (_same(first, q, "The centers and the spread must measure the same thing") for q in (second, spread))
    if s.value <= 0:
        raise OperationError("The spread must be more than 0.")
    gap = Quantity(abs(b.value - first.value), first.unit)
    k = gap.value / s.value
    say = [f"The centers are {_n(first)} and {_n(b)}: {_n(gap)} apart.", f"Measure that with the spread, {_n(s)}, as the ruler: it fits {friendly(k)} times.",
           "The more times it fits, the less the two groups overlap."]
    return Outcome(Quantity(k, NONE), say=say, math=[f"{_x(max(first.value, b.value))} − {_wrap(min(first.value, b.value))} = {_x(gap.value)}", f"{_x(gap.value)} ÷ {_x(s.value)} = {_x(k)}"], kind="distance measured in spreads",
                   picture={"type": "hops", "start": min(first, b, key=lambda q: q.value).as_json(), "end": max(first, b, key=lambda q: q.value).as_json(), "size": s.as_json(), "count": friendly(k)})


_MARGIN = {"": "width", "width": "width", "wide": "width", "low": "low", "lowest": "low", "high": "high", "highest": "high"}


def margin(estimate: Quantity, give: Quantity, find: str = "", **_: object) -> Outcome:
    """An estimate, give or take a margin of error: the interval it stands for."""
    want = choose(find, _MARGIN, "thing to find")
    g = give if give.unit.symbol == estimate.unit.symbol or not give.unit.symbol else _same(estimate, give, "The margin must measure the same thing as the estimate")
    if g.value < 0:
        raise OperationError("Give the margin of error as a size, like 5.")
    u = estimate.unit
    lo, hi = estimate.value - g.value, estimate.value + g.value
    s = lambda v: show(v, u)  # noqa: E731
    say = [f"Give or take {s(g.value)} means it could be that much lower or that much higher: from {s(lo)} to {s(hi)}."]
    v = {"width": hi - lo, "low": lo, "high": hi}[want]
    if want == "width":
        say.append(f"The margin counts twice, once on each side, so the interval is {friendly(v) + " percentage points" if u.symbol == "%" else s(v)} wide.")
    result: Quantity = Quantity(v, u)
    if want == "width" and u.symbol == "%":
        result = ShownResult(v, u, f"{friendly(v)} percentage points")
    return Outcome(result, say=say, math=[f"{_x(estimate.value)} ± {_x(g.value)}: {_x(lo)} to {_x(hi)}", *([f"2 × {_x(g.value)} = {_x(v)}"] if want == "width" else [])], kind="give or take",
                   picture={"type": "number_line", "marks": [{"value": exact_text(lo), "label": s(lo), "answer": True}, {"value": exact_text(estimate.value), "label": s(estimate.value)}, {"value": exact_text(hi), "label": s(hi), "answer": True}]})


def ratio_fraction(this: Quantity, other: Quantity, find: str = "", **_: object) -> Outcome:
    """A ratio written as a fraction: this to the other, or this out of everything."""
    want = choose(find, {"": "to", "to": "to", "to the other": "to", "ratio": "to", "of all": "all", "all": "all", "whole": "all", "out of all": "all"}, "comparison")
    b = other if this.unit.dim in ("count", "none") and other.unit.dim in ("count", "none") else _same(this, other, "Both sides must measure the same thing")
    if this.value < 0 or b.value <= 0:
        raise OperationError("A ratio needs numbers above 0.")
    whole = this.value + b.value
    under = whole if want == "all" else b.value
    v = this.value / under
    raw = f"{_expr.x(this.value)}/{_expr.x(under)}"
    say = [f"There are {_n(this)} and {_n(b)}." if want == "to" else f"{_n(this)} and {_n(b)} make {friendly(whole)} altogether.",
           f"The first thing named goes on top, and what it is compared with goes underneath: {raw}" + (f", which is {_expr.f(v)}." if raw != _expr.f(v) else "."),
           f"This compares one side with {'the other side. Out of everything it would be ' + _expr.f(this.value / whole) + ', a different question.' if want == 'to' else 'everything. Against just the other side it would be ' + _expr.f(this.value / b.value) + ', a different question.'}"]
    words = _expr.f(v) if v.denominator == 1 else f"{_expr.f(v)} ({'about ' if (v * 1000).denominator != 1 else ''}{approx_text(v)})"
    return Outcome(ShownResult(v, NONE, words), say=say, math=[f"{raw} = {_expr.f(v)}" if raw != _expr.f(v) else raw], kind="a ratio as a fraction",
                   picture={"type": "ratio_bar", "total": Quantity(whole, NONE).as_json(), "this": this.as_json(), "rest": b.as_json(), "mine": {"value": exact_text(v), "unit": "", "display": words}, "asks": "this side out of all" if want == "all" else "this side to the other"})


OPERATIONS = {
    "two_groups": (two_groups, ("first", "second", "both"), ("find",)),
    "independent": (independent, ("first", "second", "both"), ()),
    "groups_apart": (groups_apart, ("first", "second", "spread"), ()),
    "margin": (margin, ("estimate", "give"), ("find",)),
    "ratio_fraction": (ratio_fraction, ("this", "other"), ("find",)),
    "summary": (summary, ("parts",), ("find",)),
    "typical": (typical, ("parts",), ()),
    "probability": (probability, ("ways", "total"), ()),
    "outcomes": (outcomes, ("parts",), ("sum",)),
    "ratio_share": (ratio_share, ("total", "this", "rest"), ()),
}
