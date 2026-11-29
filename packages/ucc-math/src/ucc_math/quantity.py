"""A quantity is an exact value with a unit."""

from __future__ import annotations

from dataclasses import dataclass
from fractions import Fraction

from .numbers import approx_text, exact_text, friendly, group_thousands, parse_number
from .units import NONE, Unit, parse_unit


class QuantityError(ValueError):
    pass


@dataclass(frozen=True)
class Quantity:
    value: Fraction
    unit: Unit

    @staticmethod
    def parse(raw: object) -> "Quantity":
        if not isinstance(raw, dict):
            raise QuantityError("Each value needs a number and a unit.")
        return Quantity(parse_number(raw.get("value")), parse_unit(raw.get("unit")))

    def to(self, unit: Unit) -> "Quantity":
        if not self.unit.compatible(unit):
            raise QuantityError(
                f"{describe_dim(self.unit)} and {describe_dim(unit)} can't be compared."
            )
        if self.unit.dim == "count":
            return Quantity(self.value, unit)
        return Quantity(self.value * self.unit.factor / unit.factor, unit)

    @property
    def base(self) -> Fraction:
        return self.value * self.unit.factor

    def text(self) -> str:
        return show(self.value, self.unit)

    def as_json(self) -> dict:
        return {"value": exact_text(self.value), "unit": self.unit.symbol, "display": self.text()}


def show(value: Fraction, unit: Unit) -> str:
    if unit.money_prefix:
        sign = "-" if value < 0 else ""
        cents = abs(value) * 100
        if cents.denominator == 1:
            whole, c = divmod(cents.numerator, 100)
            amount = group_thousands(str(whole)) + (f".{c:02d}" if c else "")
            return f"{sign}${amount}"
        return f"about {sign}${group_thousands(approx_text(abs(value), 2))}"
    number = friendly(value)
    if unit is NONE or unit.symbol == "":
        return number
    if unit.symbol == "%":
        if " (about " in number:
            exact, approx = number.split(" (about ")
            return f"{exact}% (about {approx.rstrip(')')}%)"
        return f"{number}%"
    return f"{number} {unit.symbol}"


def describe_dim(unit: Unit) -> str:
    names = {
        "mass": "a weight", "length": "a length", "area": "an area", "volume": "a volume",
        "time": "a time", "money": "an amount of money", "count": "a count", "none": "a plain number",
    }
    return f"{names[unit.dim]} ({unit.symbol})" if unit.symbol else names[unit.dim]
