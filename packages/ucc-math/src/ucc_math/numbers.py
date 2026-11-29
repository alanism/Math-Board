"""Exact number parsing and display.

Every value inside the engine is a fractions.Fraction. Floats never enter:
input arrives as text ("300", "1.25", "3/2", "1 1/2", "12,000") and leaves as text.
"""

from __future__ import annotations

import re
from fractions import Fraction

MAX_DIGITS = 30  # refuse absurd inputs rather than spend time on them

_MIXED = re.compile(r"^([+-]?\d+)\s+(\d+)/(\d+)$")
_FRACTION = re.compile(r"^([+-]?\d+)/(\d+)$")
_DECIMAL = re.compile(r"^[+-]?(\d+\.?\d*|\.\d+)$")


class NumberError(ValueError):
    pass


def parse_number(raw: object) -> Fraction:
    """Parse user text into an exact Fraction."""
    if isinstance(raw, bool):
        raise NumberError("A number is needed here, not true/false.")
    if isinstance(raw, int):
        text = str(raw)
    elif isinstance(raw, str):
        text = raw.strip().replace(",", "").replace("−", "-")
    else:
        raise NumberError("Numbers must be sent as text, for example \"1.5\" or \"3/2\".")
    if not text:
        raise NumberError("This number is empty.")
    if sum(ch.isdigit() for ch in text) > MAX_DIGITS:
        raise NumberError("This number has too many digits.")
    if m := _MIXED.match(text):
        whole, num, den = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if den == 0:
            raise NumberError("A fraction can't have 0 at the bottom.")
        sign = -1 if text.startswith("-") else 1
        return Fraction(whole) + sign * Fraction(num, den)
    if m := _FRACTION.match(text):
        if int(m.group(2)) == 0:
            raise NumberError("A fraction can't have 0 at the bottom.")
        return Fraction(int(m.group(1)), int(m.group(2)))
    if _DECIMAL.match(text):
        return Fraction(text)
    raise NumberError(f"\"{raw}\" isn't a number I can read. Try 300, 1.5 or 3/2.")


def _terminates(value: Fraction) -> bool:
    den = value.denominator
    for p in (2, 5):
        while den % p == 0:
            den //= p
    return den == 1


def exact_text(value: Fraction) -> str:
    """Exact machine form: integer, terminating decimal, or a/b."""
    if value.denominator == 1:
        return str(value.numerator)
    if _terminates(value):
        return _decimal_text(value)
    return f"{value.numerator}/{value.denominator}"


def _decimal_text(value: Fraction) -> str:
    sign = "-" if value < 0 else ""
    value = abs(value)
    whole, rest = divmod(value.numerator, value.denominator)
    digits = []
    # Terminating, so this loop ends; MAX_DIGITS bounds it anyway.
    while rest and len(digits) < 60:
        rest *= 10
        d, rest = divmod(rest, value.denominator)
        digits.append(str(d))
    return f"{sign}{whole}." + "".join(digits) if digits else f"{sign}{whole}"


def approx_text(value: Fraction, places: int = 3) -> str:
    """Rounded decimal for reading, half away from zero."""
    scale = 10**places
    scaled = abs(value) * scale
    rounded = int(scaled + Fraction(1, 2))
    sign = "-" if value < 0 and rounded else ""
    whole, frac = divmod(rounded, scale)
    text = f"{whole}.{frac:0{places}d}".rstrip("0").rstrip(".")
    return sign + text


def group_thousands(text: str) -> str:
    sign = "-" if text.startswith("-") else ""
    body = text.lstrip("-")
    whole, _, frac = body.partition(".")
    if len(whole) > 3:
        whole = f"{int(whole):,}"
    return sign + whole + ("." + frac if frac else "")


def friendly(value: Fraction) -> str:
    """Human form: 450, 1.5, 1 1/2-style mixed numbers, or a fraction with an approximation."""
    if value.denominator == 1:
        return group_thousands(str(value.numerator))
    if _terminates(value) and len(_decimal_text(value)) <= 12:
        return group_thousands(_decimal_text(value))
    whole, rest = divmod(abs(value.numerator), value.denominator)
    sign = "-" if value < 0 else ""
    if whole:
        exact = f"{sign}{whole} {rest}/{value.denominator}"
    else:
        exact = f"{sign}{rest}/{value.denominator}"
    return f"{exact} (about {approx_text(value)})"


_PART_WORDS = {
    Fraction(1, 2): "half", Fraction(1, 3): "a third", Fraction(2, 3): "two thirds",
    Fraction(1, 4): "a quarter", Fraction(3, 4): "three quarters", Fraction(1, 5): "a fifth",
    Fraction(2, 5): "two fifths", Fraction(1, 10): "a tenth", Fraction(1, 8): "an eighth",
}


def part_words(value: Fraction) -> str:
    """'a quarter', 'two thirds', or the number itself."""
    return _PART_WORDS.get(value, friendly(value))


def times_words(value: Fraction) -> str:
    """'twice', 'one and a half times', '3 times', 'three quarters of'."""
    named = {
        Fraction(2): "twice",
        Fraction(3, 2): "one and a half times",
        Fraction(1, 2): "half",
        Fraction(1, 4): "a quarter of",
        Fraction(3, 4): "three quarters of",
        Fraction(1, 3): "a third of",
        Fraction(2, 3): "two thirds of",
        Fraction(1): "the same as",
    }
    if value in named:
        return named[value]
    return f"{friendly(value)} times"
