"""Units with dimensions and exact conversion factors.

A unit has a dimension (mass, length, area, volume, time, money, count or none)
and an exact factor to the base unit of that dimension. Words the engine does not
know ("servings", "people", "coats") become count units, so everyday nouns work.

A rate is one unit per another: "miles per gallon", "$/gal", "$ an hour", "mpg". It keeps
both parts, so 680 miles shared by 28 miles per gallon is 24 2/7 gallons, and 24 2/7 gallons
at $3.89 per gallon is $94.47.
"""

from __future__ import annotations

import re

from dataclasses import dataclass
from fractions import Fraction


@dataclass(frozen=True)
class Unit:
    symbol: str
    dim: str  # mass, length, area, volume, time, money, count, none
    factor: Fraction  # value_in_base = value * factor
    money_prefix: bool = False
    num: "Unit | None" = None  # a rate's top: miles in miles per gallon
    den: "Unit | None" = None  # a rate's bottom: gallon
    num_text: str = ""  # how the user wrote each part, for showing it back
    den_text: str = ""

    def compatible(self, other: "Unit") -> bool:
        if self.dim == "rate" or other.dim == "rate":
            return (self.dim == other.dim and self.num.compatible(other.num)  # type: ignore[union-attr]
                    and self.den.compatible(other.den))  # type: ignore[union-attr]
        if self.dim == "count" and other.dim == "count":
            return True
        return self.dim == other.dim


F = Fraction

_TABLE: list[Unit] = [
    # mass, base g
    Unit("mg", "mass", F(1, 1000)), Unit("g", "mass", F(1)), Unit("kg", "mass", F(1000)),
    Unit("oz", "mass", F(28349523125, 1000000000)), Unit("lb", "mass", F(45359237, 100000)),
    # length, base cm
    Unit("mm", "length", F(1, 10)), Unit("cm", "length", F(1)), Unit("m", "length", F(100)),
    Unit("km", "length", F(100000)), Unit("in", "length", F(254, 100)),
    Unit("ft", "length", F(3048, 100)), Unit("yd", "length", F(9144, 100)),
    Unit("mi", "length", F(1609344, 10)),
    # area, base cm²
    Unit("cm²", "area", F(1)), Unit("m²", "area", F(10000)),
    Unit("in²", "area", F(254, 100) ** 2), Unit("ft²", "area", F(3048, 100) ** 2),
    Unit("yd²", "area", F(9144, 100) ** 2),
    # volume, base ml
    Unit("ml", "volume", F(1)), Unit("L", "volume", F(1000)),
    Unit("tsp", "volume", F(492892159375, 100000000000)),
    Unit("tbsp", "volume", F(1478676478125, 100000000000)),
    Unit("cup", "volume", F(2365882365, 10000000)),
    Unit("fl oz", "volume", F(295735295625, 10000000000)),
    Unit("gal", "volume", F(3785411784, 1000000)),
    Unit("cm³", "volume", F(1)), Unit("m³", "volume", F(1000000)),
    Unit("in³", "volume", F(254, 100) ** 3), Unit("ft³", "volume", F(3048, 100) ** 3),
    Unit("yd³", "volume", F(9144, 100) ** 3),
    # time, base minute
    Unit("s", "time", F(1, 60)), Unit("min", "time", F(1)), Unit("h", "time", F(60)),
    Unit("day", "time", F(1440)), Unit("week", "time", F(10080)),
    # money, base $
    Unit("$", "money", F(1), money_prefix=True),
    # pure numbers
    Unit("", "none", F(1)), Unit("%", "none", F(1, 100)),
    # angles, and temperatures, which don't convert by multiplying alone
    Unit("°", "angle", F(1)), Unit("°C", "celsius", F(1)), Unit("°F", "fahrenheit", F(1)),
]

_ALIASES = {
    "gram": "g", "grams": "g", "kilogram": "kg", "kilograms": "kg", "kgs": "kg",
    "ounce": "oz", "ounces": "oz", "pound": "lb", "pounds": "lb", "lbs": "lb",
    "millimetre": "mm", "millimeter": "mm", "centimetre": "cm", "centimeter": "cm",
    "metre": "m", "meter": "m", "metres": "m", "meters": "m", "kilometre": "km",
    "kilometer": "km", "inch": "in", "inches": "in", "foot": "ft", "feet": "ft",
    "yard": "yd", "yards": "yd", "mile": "mi", "miles": "mi",
    "cm2": "cm²", "m2": "m²", "in2": "in²", "ft2": "ft²", "yd2": "yd²",
    "sq cm": "cm²", "sq m": "m²", "sq in": "in²", "sq ft": "ft²", "sq yd": "yd²",
    "square feet": "ft²", "square metres": "m²", "square meters": "m²",
    "cm3": "cm³", "m3": "m³", "in3": "in³", "ft3": "ft³", "yd3": "yd³",
    "cubic centimetres": "cm³", "cubic centimeters": "cm³", "cubic cm": "cm³", "cubic metres": "m³",
    "cubic meters": "m³", "cubic m": "m³", "cubic inches": "in³", "cubic in": "in³", "cubic feet": "ft³",
    "cubic ft": "ft³", "cubic yards": "yd³", "cubic yd": "yd³",
    "square centimetres": "cm²", "square centimeters": "cm²", "square cm": "cm²", "square inches": "in²",
    "square yards": "yd²", "square foot": "ft²",
    "millilitre": "ml", "milliliter": "ml", "mL": "ml", "l": "L", "litre": "L", "liter": "L",
    "litres": "L", "liters": "L", "teaspoon": "tsp", "teaspoons": "tsp",
    "tablespoon": "tbsp", "tablespoons": "tbsp", "cups": "cup", "gallon": "gal", "gallons": "gal",
    "sec": "s", "second": "s", "seconds": "s", "minute": "min", "minutes": "min", "mins": "min",
    "hour": "h", "hours": "h", "hr": "h", "hrs": "h", "days": "day", "weeks": "week",
    "usd": "$", "USD": "$", "dollar": "$", "dollars": "$",
    "percent": "%", "per cent": "%",
    "degree": "°", "degrees": "°", "deg": "°", "degrees C": "°C", "degrees Celsius": "°C", "degrees F": "°F", "degrees Fahrenheit": "°F",
}

_BY_SYMBOL = {u.symbol: u for u in _TABLE}
_SQUARE_OF = {"cm": "cm²", "m": "m²", "in": "in²", "ft": "ft²", "yd": "yd²"}
NONE = _BY_SYMBOL[""]
MAX_UNIT_CHARS = 24


class UnitError(ValueError):
    pass


_RATE_ALIASES = {"mpg": ("miles", "gallon"), "mph": ("miles", "hour"), "kph": ("km", "hour"), "km/h": ("km", "hour")}
_RATE = re.compile(r"^(.+?)\s*(?:/|\s+per\s+|\s+an?\s+|\s+each\s+)\s*(.+)$", re.IGNORECASE)


def _rate(text: str) -> Unit | None:
    """ "miles per gallon", "$/gal", "$ an hour", "mpg" as a rate; None if it isn't one."""
    parts = _RATE_ALIASES.get(text.lower())
    if not parts:
        m = _RATE.match(text)
        if not m:
            return None
        parts = (m.group(1).strip(), m.group(2).strip())
    top_text, bottom_text = parts
    top, bottom = parse_unit(top_text), parse_unit(bottom_text)
    if top.dim == "rate" or bottom.dim == "rate" or bottom.dim == "none":
        raise UnitError(f"\"{text}\" isn't a rate I can use.")
    return Unit(f"{top.symbol}/{bottom.symbol}", "rate", top.factor / bottom.factor, top.money_prefix,
                num=top, den=bottom, num_text=top_text, den_text=bottom_text)


def rate_of(top: Unit, bottom: Unit) -> Unit:
    """The rate one quantity makes per another: $ for each gallon."""
    return Unit(f"{top.symbol}/{bottom.symbol}", "rate", top.factor / bottom.factor, top.money_prefix,
                num=top, den=bottom, num_text=top.symbol, den_text=bottom.symbol)


def parse_unit(raw: object) -> Unit:
    if raw is None:
        return NONE
    if not isinstance(raw, str):
        raise UnitError("A unit must be text, for example \"g\" or \"servings\".")
    text = " ".join(raw.split())
    if len(text) > MAX_UNIT_CHARS:
        raise UnitError("That unit name is too long.")
    if text not in _BY_SYMBOL and not _ALIASES.get(text) and not _ALIASES.get(text.lower()):
        rate = _rate(text)
        if rate:
            return rate
    if text in _BY_SYMBOL:
        return _BY_SYMBOL[text]
    key = _ALIASES.get(text) or _ALIASES.get(text.lower())
    if key:
        return _BY_SYMBOL[key]
    if text.lower() in _BY_SYMBOL:
        return _BY_SYMBOL[text.lower()]
    if not all(ch.isalpha() or ch in " -'" for ch in text):
        raise UnitError(f"\"{text}\" isn't a unit I know.")
    return Unit(text, "count", F(1))


def square_of(unit: Unit) -> Unit | None:
    sym = _SQUARE_OF.get(unit.symbol)
    return _BY_SYMBOL[sym] if sym else None


_CUBE_OF = {"cm": "cm³", "m": "m³", "in": "in³", "ft": "ft³", "yd": "yd³"}


def cube_of(unit: Unit) -> Unit | None:
    sym = _CUBE_OF.get(unit.symbol)
    return _BY_SYMBOL[sym] if sym else None


def edge_of(volume_unit: Unit) -> Unit | None:
    for edge, cube in _CUBE_OF.items():
        if cube == volume_unit.symbol:
            return _BY_SYMBOL[edge]
    return None


def side_of(area_unit: Unit) -> Unit | None:
    for side, sq in _SQUARE_OF.items():
        if sq == area_unit.symbol:
            return _BY_SYMBOL[side]
    return None


def by_symbol(symbol: str) -> Unit:
    return _BY_SYMBOL[symbol]
