"""Units with dimensions and exact conversion factors.

A unit has a dimension (mass, length, area, volume, time, money, count or none)
and an exact factor to the base unit of that dimension. Words the engine does not
know ("servings", "people", "coats") become count units, so everyday nouns work.
"""

from __future__ import annotations

from dataclasses import dataclass
from fractions import Fraction


@dataclass(frozen=True)
class Unit:
    symbol: str
    dim: str  # mass, length, area, volume, time, money, count, none
    factor: Fraction  # value_in_base = value * factor
    money_prefix: bool = False

    def compatible(self, other: "Unit") -> bool:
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
    # time, base minute
    Unit("s", "time", F(1, 60)), Unit("min", "time", F(1)), Unit("h", "time", F(60)),
    Unit("day", "time", F(1440)), Unit("week", "time", F(10080)),
    # money, base $
    Unit("$", "money", F(1), money_prefix=True),
    # pure numbers
    Unit("", "none", F(1)), Unit("%", "none", F(1, 100)),
]

_ALIASES = {
    "gram": "g", "grams": "g", "kilogram": "kg", "kilograms": "kg", "kgs": "kg",
    "ounce": "oz", "ounces": "oz", "pound": "lb", "pounds": "lb", "lbs": "lb",
    "millimetre": "mm", "millimeter": "mm", "centimetre": "cm", "centimeter": "cm",
    "metre": "m", "meter": "m", "metres": "m", "meters": "m", "kilometre": "km",
    "kilometer": "km", "inch": "in", "inches": "in", "foot": "ft", "feet": "ft",
    "yard": "yd", "yards": "yd",
    "cm2": "cm²", "m2": "m²", "in2": "in²", "ft2": "ft²", "yd2": "yd²",
    "sq cm": "cm²", "sq m": "m²", "sq in": "in²", "sq ft": "ft²", "sq yd": "yd²",
    "square feet": "ft²", "square metres": "m²", "square meters": "m²",
    "millilitre": "ml", "milliliter": "ml", "mL": "ml", "l": "L", "litre": "L", "liter": "L",
    "litres": "L", "liters": "L", "teaspoon": "tsp", "teaspoons": "tsp",
    "tablespoon": "tbsp", "tablespoons": "tbsp", "cups": "cup", "gallon": "gal", "gallons": "gal",
    "sec": "s", "second": "s", "seconds": "s", "minute": "min", "minutes": "min", "mins": "min",
    "hour": "h", "hours": "h", "hr": "h", "hrs": "h", "days": "day", "weeks": "week",
    "usd": "$", "USD": "$", "dollar": "$", "dollars": "$",
    "percent": "%", "per cent": "%",
}

_BY_SYMBOL = {u.symbol: u for u in _TABLE}
_SQUARE_OF = {"cm": "cm²", "m": "m²", "in": "in²", "ft": "ft²", "yd": "yd²"}
NONE = _BY_SYMBOL[""]
MAX_UNIT_CHARS = 24


class UnitError(ValueError):
    pass


def parse_unit(raw: object) -> Unit:
    if raw is None:
        return NONE
    if not isinstance(raw, str):
        raise UnitError("A unit must be text, for example \"g\" or \"servings\".")
    text = " ".join(raw.split())
    if len(text) > MAX_UNIT_CHARS:
        raise UnitError("That unit name is too long.")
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


def side_of(area_unit: Unit) -> Unit | None:
    for side, sq in _SQUARE_OF.items():
        if sq == area_unit.symbol:
            return _BY_SYMBOL[side]
    return None


def by_symbol(symbol: str) -> Unit:
    return _BY_SYMBOL[symbol]
