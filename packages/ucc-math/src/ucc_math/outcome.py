"""What every operation returns, and the small helpers they share."""

from __future__ import annotations

from dataclasses import dataclass, field
from fractions import Fraction

from .numbers import exact_text
from .quantity import Quantity, QuantityError
from .units import NONE, Unit


class OperationError(ValueError):
    pass


@dataclass
class Outcome:
    result: Quantity
    say: list[str]
    math: list[str]
    kind: str
    picture: dict = field(default_factory=dict)
    check: str = ""  # another way to see that the result is right, worked out from the result itself


def _n(q: Quantity) -> str:
    return q.text()


def _x(value: Fraction) -> str:
    return exact_text(value)


def _same(a: Quantity, b: Quantity, why: str) -> Quantity:
    try:
        return b.to(a.unit)
    except QuantityError as err:
        raise OperationError(f"{why}: {err}") from None


def describe(unit: Unit) -> str:
    from .quantity import describe_dim
    return describe_dim(unit)


def singular(noun: str) -> str:
    """'boxes' → 'box', 'cans' → 'can', 'berries' → 'berry', 'glass' stays 'glass'."""
    low = noun.lower()
    if low.endswith(("ses", "xes", "zes", "ches", "shes")) and len(noun) > 4:
        return noun[:-2]
    if low.endswith("ies") and len(noun) > 4:
        return noun[:-3] + "y"
    if low.endswith("s") and not low.endswith("ss") and len(noun) > 2:
        return noun[:-1]
    return noun


def _countlike(q: Quantity) -> bool:
    return q.unit.dim in ("count", "none")


@dataclass(frozen=True)
class TextResult(Quantity):
    """An answer that isn't one number: 10x + 14, x < -1, (4, 6). It can't feed a later step."""

    words: str = ""

    def text(self) -> str:
        return self.words

    def as_json(self) -> dict:
        return {"value": self.words.replace("−", "-"), "unit": "", "display": self.words}


@dataclass(frozen=True)
class ShownResult(Quantity):
    """An exact value with its own way of being written: "about 4.1", "0.333… (the 3 repeats)"."""

    words: str = ""

    def text(self) -> str:
        return self.words


def worded(words: str) -> TextResult:
    return TextResult(Fraction(0), NONE, words)


def about(q: Quantity) -> ShownResult:
    shown = q.text()
    return ShownResult(q.value, q.unit, shown if shown.startswith("about ") else f"about {shown}")


def choose(value: str, options: dict[str, str], what: str) -> str:
    """One of a few named choices, forgiving about capitals and spaces."""
    key = " ".join((value or "").lower().replace("_", " ").replace("-", " ").split())
    if key in options:
        return options[key]
    raise OperationError(f"I don't know the {what} \"{value}\". Try {', '.join(dict.fromkeys(options.values()))}.")
