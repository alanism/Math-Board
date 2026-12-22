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


_SINGULAR = {"gal": "gallon", "h": "hour", "min": "minute", "s": "second", "lb": "pound", "mi": "mile",
             "L": "litre", "day": "day", "week": "week", "kg": "kg", "g": "g", "ft": "foot", "m": "metre",
             "km": "km", "oz": "ounce", "ft²": "square foot", "m²": "square metre", "cup": "cup"}


def show(value: Fraction, unit: Unit) -> str:
    if unit.dim == "rate":
        top = show(value, unit.num) if unit.num.money_prefix else f"{friendly(value)} {unit.num_text or unit.num.symbol}"  # type: ignore[union-attr,arg-type]
        bottom = unit.den_text or unit.den.symbol  # type: ignore[union-attr]
        return f"{top} per {_SINGULAR.get(bottom, _SINGULAR.get(unit.den.symbol, bottom))}"  # type: ignore[union-attr]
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
    if unit.symbol.startswith("°"):
        return number.replace(" (about", f"{unit.symbol} (about") if " (about" in number else f"{number}{unit.symbol}"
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
        "rate": "a rate", "angle": "an angle", "celsius": "a temperature", "fahrenheit": "a temperature",
    }
    return f"{names[unit.dim]} ({unit.symbol})" if unit.symbol else names[unit.dim]
