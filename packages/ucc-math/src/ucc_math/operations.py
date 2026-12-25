"""The fixed set of operations.

Each operation takes named roles (original, new, amount, ...) so a result can
never silently use the wrong number for a job: percent change always divides by
the original, scaling always divides the target count by the starting count.

Each returns the answer plus the reasoning in plain sentences first (the Greek and
Lockhart way: say what is happening), the symbolic line second, and the numbers a
picture needs. Pictures are drawn only from these numbers.
"""

from __future__ import annotations

from dataclasses import dataclass
from fractions import Fraction
from math import ceil
from typing import Callable

from .numbers import approx_text, friendly, part_words, times_words
from .outcome import Outcome, OperationError, _countlike, _n, _same, _x, describe, singular, worded
from .quantity import Quantity, QuantityError, show
from .units import NONE, Unit, by_symbol, parse_unit, rate_of, side_of, square_of
from . import algebra, data, expressions as _expr, figures, number_sense, patterns, reading, relations, shapes, surds


# --- operations -------------------------------------------------------------


def _check(right: bool, line: str) -> str:
    """A line someone can check a step with, worked backwards from its result. Left out when the
    numbers can only be shown rounded, because then the line wouldn't quite add up on paper."""
    return line if right and "about" not in line and "≈" not in line else ""


def scale(amount: Quantity, from_count: Quantity, to_count: Quantity, **_: object) -> Outcome:
    to_c = _same(from_count, to_count, "The two counts must be the same kind of thing")
    if from_count.value == 0:
        raise OperationError("You can't scale from 0, there is nothing to compare with.")
    factor = to_c.value / from_count.value
    result = Quantity(amount.value * factor, amount.unit)
    return Outcome(
        result,
        say=[
            f"{_n(to_c)} is {times_words(factor)} {_n(from_count)}.",
            f"So you need {times_words(factor)} the {_n(amount)}: {_n(result)}.",
        ],
        math=[
            f"{_x(to_c.value)} ÷ {_x(from_count.value)} = {_x(factor)}",
            f"{_x(amount.value)} × {_x(factor)} = {_x(result.value)}",
        ],
        kind="scaling (same ratio)",
        picture={
            "type": "ratio_table",
            "rows": [
                {"count": from_count.as_json(), "amount": amount.as_json()},
                {"count": to_c.as_json(), "amount": result.as_json()},
            ],
            "factor": _x(factor),
        },
        check=_check(result.value * from_count.value == amount.value * to_c.value,
                     f"{_n(amount)} ÷ {friendly(from_count.value)} and {_n(result)} ÷ {friendly(to_c.value)} both come to {show(amount.value / from_count.value, amount.unit)}."),
    )


def percent_change(original: Quantity, new: Quantity, **_: object) -> Outcome:
    new_v = _same(original, new, "Before and after must measure the same thing")
    if original.value == 0:
        raise OperationError("A change from 0 has no percentage; there is nothing to compare with.")
    change = new_v.value - original.value
    ratio = change / original.value
    pct = ratio * 100
    direction = "up" if change > 0 else "down" if change < 0 else "unchanged"
    change_q = Quantity(abs(change), original.unit)
    result = Quantity(pct, by_symbol("%"))
    say = [
        f"It went from {_n(original)} to {_n(new_v)}, {direction} by {_n(change_q)}.",
        f"Measured against where it started ({_n(original)}), that change is {part_words(abs(ratio))} of it.",
        f"As a percentage of the start: {show(pct, result.unit)}.",
    ]
    if direction == "unchanged":
        say = [f"It started and ended at {_n(original)}: no change."]
    return Outcome(
        result,
        say=say,
        math=[
            f"{_x(new_v.value)} − {_x(original.value)} = {_x(change)}",
            f"{_x(change)} ÷ {_x(original.value)} = {_x(ratio)}",
            f"{_x(ratio)} × 100 = {_x(pct)}%",
        ],
        kind="percent change",
        picture={
            "type": "percent_bar",
            "original": original.as_json(),
            "new": new_v.as_json(),
            "change": Quantity(change, original.unit).as_json(),
        },
    )


def percent_of(whole: Quantity, percent: Quantity, **_: object) -> Outcome:
    if percent.unit.dim != "none":
        raise OperationError("The percent should be a plain percentage, like 15%.")
    p = percent.value  # "15 %" and a plain "15" both mean fifteen percent
    part = Quantity(whole.value * p / 100, whole.unit)
    easy = 10 if p >= 10 and p % 10 == 0 else 1
    one = Quantity(whole.value * easy / 100, whole.unit)
    return Outcome(
        part,
        say=[
            f"{friendly(p)}% means {friendly(p)} out of every 100.",
            f"{friendly(p)}% of {_n(whole)} is {_n(part)}.",
        ],
        math=[f"{_x(whole.value)} × {_x(p)} ÷ 100 = {_x(part.value)}"],
        kind="percent of an amount",
        picture={"type": "part_of_whole", "whole": whole.as_json(), "part": part.as_json(), "percent": _x(p), "ask": "part"},
        check="" if p == easy else _check(one.value * (p / easy) == part.value, f"{easy}% of {_n(whole)} is {_n(one)}, and {friendly(p / easy)} of those make {_n(part)}."),
    )


def as_percent(part: Quantity, whole: Quantity, **_: object) -> Outcome:
    part_c = _same(whole, part, "The part and the whole must measure the same thing")
    if whole.value == 0:
        raise OperationError("A whole of 0 has no percentages.")
    ratio = part_c.value / whole.value
    pct = ratio * 100
    return Outcome(
        Quantity(pct, by_symbol("%")),
        say=[
            f"Out of {_n(whole)}, the part is {_n(part_c)}: {part_words(ratio)} of the whole.",
            f"Out of every 100, that is {friendly(pct)}, so {show(pct, by_symbol('%'))}.",
        ],
        math=[f"{_x(part_c.value)} ÷ {_x(whole.value)} = {_x(ratio)}", f"{_x(ratio)} × 100 = {_x(pct)}%"],
        kind="what percent of the whole",
        picture={"type": "part_of_whole", "whole": whole.as_json(), "part": part_c.as_json(), "percent": approx_text(pct, 4), "ask": "percent"},
    )


def add(parts: list[Quantity], **_: object) -> Outcome:
    if not parts:
        raise OperationError("There is nothing to add up.")
    first = parts[0]
    converted = [_same(first, q, "Everything added must be the same kind of thing") for q in parts]
    total = Quantity(sum((q.value for q in converted), Fraction(0)), first.unit)
    others = Quantity(total.value - converted[-1].value, first.unit)
    front = converted[0] if len(converted) == 2 else None
    return Outcome(
        total,
        say=[f"Put the pieces end to end: {', '.join(_n(q) for q in converted)} make {_n(total)} altogether."],
        math=[" + ".join(_x(q.value) for q in converted) + f" = {_x(total.value)}"],
        kind="total",
        picture={"type": "bar_parts", "parts": [q.as_json() for q in converted], "total": total.as_json()},
        check="" if len(converted) < 2 else _check(others.value + converted[-1].value == total.value,
                                                   f"Take {_n(converted[-1])} back off {_n(total)} and you have {_n(others)}, " + ("the other piece." if front else "the rest of the pieces.")),
    )


def subtract(whole: Quantity, part: Quantity, **_: object) -> Outcome:
    part_c = _same(whole, part, "You can only take away the same kind of thing")
    rest = Quantity(whole.value - part_c.value, whole.unit)
    say = [f"Start with {_n(whole)} and take away {_n(part_c)}: {_n(rest)} is left."]
    if rest.value < 0:
        say.append("That is less than nothing, so the part is bigger than the whole.")
    return Outcome(
        rest,
        say=say,
        math=[f"{_x(whole.value)} − {_x(part_c.value)} = {_x(rest.value)}"],
        kind="difference",
        picture={"type": "take_away", "whole": whole.as_json(), "part": part_c.as_json(), "rest": rest.as_json()},
        check=_check(rest.value + part_c.value == whole.value, f"Put it back: {_n(rest)} + {_n(part_c)} = {_n(whole)}."),
    )


def rectangle_area(length: Quantity, width: Quantity, **_: object) -> Outcome:
    if length.unit.dim != "length":
        raise OperationError("A rectangle's length must be a length, like 4 m.")
    width_c = _same(length, width, "Both sides must be lengths")
    sq = square_of(length.unit)
    if sq is None:
        raise OperationError(f"I can't make square units from {length.unit.symbol}.")
    area = Quantity(length.value * width_c.value, sq)
    return Outcome(
        area,
        say=[
            f"A rectangle {_n(length)} long and {_n(width_c)} wide.",
            (f"Each row of squares holds {friendly(length.value)}, and there are {friendly(width_c.value)} rows: {_n(area)}."
             if width_c.value.denominator == 1 else
             f"Cover it with squares 1 {length.unit.symbol} on a side: {friendly(length.value)} in each row, and {friendly(width_c.value)} rows "
             f"(the last row is only part of a row). Together that is {_n(area)}."),
        ],
        math=[f"{_x(length.value)} × {_x(width_c.value)} = {_x(area.value)} {sq.symbol}"],
        kind="area of a rectangle",
        picture={"type": "rectangle", "length": length.as_json(), "width": width_c.as_json(), "area": area.as_json()},
        check="" if not length.value else _check(area.value / length.value == width_c.value, f"{_n(area)} ÷ {_n(length)} = {_n(width_c)}, the other side."),
    )


def _rate_table(one: Quantity, per_one: Quantity, many: Quantity, total: Quantity) -> dict:
    """A rate as two rows of a proportion: 1 gallon goes 28 miles; 24 2/7 gallons go 680 miles."""
    return {"type": "ratio_table", "rows": [{"count": one.as_json(), "amount": per_one.as_json()},
                                            {"count": many.as_json(), "amount": total.as_json()}],
            "factor": _x(many.value / one.value) if one.value else "?"}


def _counted(unit: Unit, value: Fraction) -> Unit:
    """'per panel' gives panels: 13 panels, but 1 panel."""
    if unit.dim != "count" or not unit.symbol or value == 1 or unit.symbol.endswith("s"):
        return unit
    noun = unit.symbol
    plural = noun[:-1] + "ies" if noun.endswith("y") and noun[-2:-1] not in "aeiou" else noun + ("es" if noun.endswith(("ch", "sh", "x")) else "s")
    return Unit(plural, "count", unit.factor)


def times(count: Quantity, each: Quantity, **_: object) -> Outcome:
    # An amount at a rate: 24 2/7 gallons at $3.89 per gallon. Either input may be the rate.
    if count.unit.dim == "rate" and each.unit.dim != "rate":
        count, each = each, count
    if each.unit.dim == "rate":
        if not count.unit.compatible(each.unit.den):  # type: ignore[arg-type]
            raise OperationError(f"{_n(each)} is for each {each.unit.den_text or each.unit.den.symbol}, so it needs {describe(each.unit.den)}, not {_n(count)}.")  # type: ignore[union-attr,arg-type]
        amount = count.to(each.unit.den)  # type: ignore[arg-type]
        total = Quantity(amount.value * each.value, each.unit.num)  # type: ignore[arg-type]
        return Outcome(
            total,
            say=[f"{_n(amount)} at {_n(each)} is {_n(total)}."],
            math=[f"{_x(amount.value)} × {_x(each.value)} = {_x(total.value)}"],
            kind="a rate, in all",
            picture=_rate_table(Quantity(Fraction(1), each.unit.den), Quantity(each.value, each.unit.num), amount, total),  # type: ignore[arg-type]
        )
    if not _countlike(count):
        raise OperationError("The 'how many' should be a count, like 4 walls.")
    total = Quantity(count.value * each.value, each.unit)
    return Outcome(
        total,
        say=[f"{friendly(count.value)} lots of {_n(each)} make {_n(total)}."],
        math=[f"{_x(count.value)} × {_x(each.value)} = {_x(total.value)}"],
        kind="equal groups",
        picture={"type": "groups", "count": count.as_json(), "each": each.as_json(), "total": total.as_json()},
        check="" if not each.value else _check(total.value / each.value == count.value, f"{_n(total)} ÷ {_n(each)} = {friendly(count.value)}."),
    )


def share(total: Quantity, by: Quantity, **_: object) -> Outcome:
    if by.value == 0:
        raise OperationError("You can't share between 0.")
    # By a rate: 680 miles at 28 miles per gallon takes 24 2/7 gallons.
    if by.unit.dim == "rate":
        if not total.unit.compatible(by.unit.num):  # type: ignore[arg-type]
            raise OperationError(f"{_n(by)} counts {describe(by.unit.num)}, so it can't divide {_n(total)}.")  # type: ignore[arg-type]
        whole = total.to(by.unit.num)  # type: ignore[arg-type]
        takes = Quantity(whole.value / by.value, _counted(by.unit.den, whole.value / by.value))  # type: ignore[arg-type]
        return Outcome(
            takes,
            say=[f"At {_n(by)}, {_n(whole)} takes {_n(takes)}."],
            math=[f"{_x(whole.value)} ÷ {_x(by.value)} = {_x(takes.value)}"],
            kind="a rate: how much it takes",
            picture=_rate_table(Quantity(Fraction(1), by.unit.den), Quantity(by.value, by.unit.num), takes, whole),  # type: ignore[arg-type]
        )
    if total.unit.dim == "area" and by.unit.dim == "length":
        side_unit = side_of(total.unit)
        by_c = by.to(side_unit) if side_unit else by
        side = Quantity(total.value / by_c.value, by_c.unit)
        return Outcome(
            side,
            say=[f"A rectangle of {_n(total)} with one side {_n(by_c)} has the other side {_n(side)}."],
            math=[f"{_x(total.value)} ÷ {_x(by_c.value)} = {_x(side.value)}"],
            kind="missing side",
            picture={"type": "rectangle", "length": by_c.as_json(), "width": side.as_json(), "area": total.as_json()},
        )
    # Different kinds of thing make a rate: $45 for 12 gallons is $3.75 per gallon.
    if (not _countlike(by) and total.unit.dim not in ("none", "rate")
            and not total.unit.compatible(by.unit)):
        per = Quantity(total.value / by.value, rate_of(total.unit, by.unit))
        return Outcome(
            per,
            say=[f"{_n(total)} for {_n(by)} is {_n(per)}."],
            math=[f"{_x(total.value)} ÷ {_x(by.value)} = {_x(per.value)}"],
            kind="a rate: per one",
            picture=_rate_table(Quantity(Fraction(1), by.unit), Quantity(per.value, total.unit), by, total),
        )
    same_noun = total.unit.dim == "count" and by.unit.dim == "count" and total.unit.symbol == by.unit.symbol
    if _countlike(by) and not same_noun:
        each = Quantity(total.value / by.value, total.unit)
        noun = singular(by.unit.symbol) if by.unit.dim == "count" and by.unit.symbol else "each"
        return Outcome(
            each,
            say=[f"Share {_n(total)} equally across {_n(by)}: {_n(each)} per {noun}."],
            math=[f"{_x(total.value)} ÷ {_x(by.value)} = {_x(each.value)}"],
            kind="sharing (per one)",
            picture={"type": "sharing", "total": total.as_json(), "by": by.as_json(), "each": each.as_json()},
            check=_check(each.value * by.value == total.value, f"{friendly(by.value)} × {_n(each)} = {_n(total)}."),
        )
    by_c = _same(total, by, "To see how many times one fits in the other, they must be the same kind of thing")
    ratio = total.value / by_c.value
    return Outcome(
        Quantity(ratio, NONE),
        say=[f"{_n(by_c)} fits into {_n(total)} {friendly(ratio)} times."],
        math=[f"{_x(total.value)} ÷ {_x(by_c.value)} = {_x(ratio)}"],
        kind="how many times",
        picture={"type": "fits", "total": total.as_json(), "by": by_c.as_json(), "times": _x(ratio)},
        check=_check(ratio * by_c.value == total.value, f"{friendly(ratio)} × {_n(by_c)} = {_n(total)}."),
    )


def round_up_packs(need: Quantity, per_pack: Quantity, pack: str = "packs", **_: object) -> Outcome:
    per = _same(need, per_pack, "What you need and what one pack gives must be the same kind of thing")
    if per.value <= 0:
        raise OperationError("One pack must give more than 0.")
    exact = need.value / per.value
    whole = max(0, ceil(exact))
    unit = parse_unit(pack or "packs")
    spare = Quantity(whole * per.value - need.value, need.unit)
    say = [f"One {singular(unit.symbol)} gives {_n(per)}, and you need {_n(need)}.",
           f"That is {friendly(exact)} of them, but you can only buy whole ones: {whole} {unit.symbol}."]
    if spare.value:
        say.append(f"You'll have {_n(spare)} spare.")
    return Outcome(
        Quantity(Fraction(whole), unit),
        say=say,
        math=[f"{_x(need.value)} ÷ {_x(per.value)} = {_x(exact)}", f"round up → {whole}"],
        kind="whole packs (round up)",
        picture={"type": "packs", "need": need.as_json(), "per_pack": per.as_json(), "packs": whole, "spare": spare.as_json()},
        check="" if whole < 1 else _check((whole - 1) * per.value < need.value <= whole * per.value,
                                          (f"{whole - 1} would give {show((whole - 1) * per.value, need.unit)}, which isn't enough. " if whole > 1 else "")
                                          + f"{whole} {'give' if whole > 1 else 'gives'} {show(whole * per.value, need.unit)}, which is."),
    )


def enough(have: Quantity, need: Quantity, **_: object) -> Outcome:
    """Is there enough? The two amounts side by side, and the gap between them."""
    n = _same(have, need, "What you have and what you need must be the same kind of thing")
    gap = Quantity(abs(have.value - n.value), have.unit)
    short = have.value < n.value
    if not gap.value:
        words, way = "Yes, exactly enough", f"You need {_n(n)} and you have {_n(have)}: exactly enough."
    elif short:
        words, way = f"No, {_n(gap)} short", f"You need {_n(n)} but you have {_n(have)}, so you are {_n(gap)} short."
    else:
        words, way = f"Yes, with {_n(gap)} left", f"You need {_n(n)} and you have {_n(have)}, so {_n(gap)} is left."
    big, small = (n, have) if short else (have, n)
    return Outcome(
        worded(words),
        say=["Line the two up from the same start and look at where they end.", way],
        math=[f"{_x(have.value)} {'<' if short else '>' if gap.value else '='} {_x(n.value)}", f"{_x(big.value)} − {_x(small.value)} = {_x(gap.value)}"],
        kind="is it enough?",
        picture={"type": "enough", "have": have.as_json(), "need": n.as_json(), "gap": gap.as_json(), "short": short, "words": words},
        check="" if not gap.value else _check(small.value + gap.value == big.value, f"{_n(small)} + {_n(gap)} = {_n(big)}."),
    )


def convert(quantity: Quantity, to: str = "", **_: object) -> Outcome:
    target = parse_unit(to)
    try:
        out = quantity.to(target)
    except QuantityError as err:
        raise OperationError(str(err)) from None
    factor = quantity.unit.factor / target.factor
    return Outcome(
        out,
        say=[f"One {quantity.unit.symbol} is {friendly(factor)} {target.symbol}, so {_n(quantity)} is {_n(out)}."],
        math=[f"{_x(quantity.value)} × {_x(factor)} = {_x(out.value)}"],
        kind="unit conversion",
        picture={"type": "convert", "from": quantity.as_json(), "to": out.as_json()},
    )


@dataclass(frozen=True)
class FractionResult(Quantity):
    """A homework answer written as a fraction (17/12, and 1 5/12 alongside), not a decimal."""

    def text(self) -> str:
        v = self.value
        if v.denominator == 1:
            return str(v.numerator)
        out = _expr.f(v)
        return f"{out} ({_expr.mixed(v)})" if abs(v) > 1 else out


def arithmetic(expr: str = "", **_: object) -> Outcome:
    try:
        tree = _expr.parse(expr)
        if surds.needs_roots(tree):
            return surds.outcome(tree, expr)
        value, say, math, as_fractions = _expr.arithmetic(expr)
    except _expr.ExpressionError as err:
        raise OperationError(str(err)) from None
    result = FractionResult(value, NONE) if as_fractions else Quantity(value, NONE)
    return Outcome(
        result,
        say=say,
        math=math,
        kind="arithmetic",
        picture={"type": "arithmetic", "expr": expr, "lines": [line for line in say if "=" in line], "value": _x(value)},
    )


def solve_linear(equation: str = "", **_: object) -> Outcome:
    try:
        var, value, say, math, picture, as_fractions = _expr.solve_linear(equation)
    except _expr.ExpressionError as err:
        raise OperationError(str(err)) from None
    result = FractionResult(value, NONE) if as_fractions else Quantity(value, NONE)
    return Outcome(result, say=say, math=math, kind=f"solving for {var}", picture=picture)


OPERATIONS: dict[str, tuple[Callable[..., Outcome], tuple[str, ...], tuple[str, ...]]] = {
    # name: (function, required roles, optional text params)
    "scale": (scale, ("amount", "from_count", "to_count"), ()),
    "percent_change": (percent_change, ("original", "new"), ()),
    "percent_of": (percent_of, ("whole", "percent"), ()),
    "as_percent": (as_percent, ("part", "whole"), ()),
    "add": (add, ("parts",), ()),
    "subtract": (subtract, ("whole", "part"), ()),
    "rectangle_area": (rectangle_area, ("length", "width"), ()),
    "times": (times, ("count", "each"), ()),
    "share": (share, ("total", "by"), ()),
    "round_up_packs": (round_up_packs, ("need", "per_pack"), ("pack",)),
    "enough": (enough, ("have", "need"), ()),
    "convert": (convert, ("quantity",), ("to",)),
    # homework: worked from text, no knowns needed
    "arithmetic": (arithmetic, (), ("expr",)),
    "solve_linear": (solve_linear, (), ("equation",)),
    # homework topics, one module each
    **number_sense.OPERATIONS,
    **algebra.OPERATIONS,
    **shapes.OPERATIONS,
    **data.OPERATIONS,
    **relations.OPERATIONS,
    **reading.OPERATIONS,
    **patterns.OPERATIONS,
    **figures.OPERATIONS,
}
