"""Reading a picture: marks on a scale, clocks, plots, box plots and two-way tables.

The learner reads the marks; these say what the marks are worth and what they add up to.
"""

from __future__ import annotations

import re
from fractions import Fraction

from .numbers import approx_text, friendly, parse_number
from .outcome import Outcome, OperationError, _n, _same, _x, choose
from .quantity import Quantity, show
from .relations import _whole
from .units import NONE, Unit, parse_unit

_LOOKS = {"": "line", "line": "line", "number line": "line", "ruler": "line", "plot": "line", "axis": "line", "grid": "line",
          "beaker": "beaker", "jug": "beaker", "thermometer": "beaker", "protractor": "protractor", "angle": "protractor", "clock": "clock"}


def read_scale(low: Quantity, high: Quantity, spaces: Quantity, marks: Quantity, look: str = "", **_: object) -> Outcome:
    """What a mark is worth: the labels on either side, how many equal spaces lie between, and how many along it is."""
    kind = choose(look, _LOOKS, "kind of scale")
    if kind == "protractor" and not low.unit.symbol and not high.unit.symbol:
        low = Quantity(low.value, parse_unit("°"))
    if low.unit.symbol and not high.unit.symbol:
        high = Quantity(high.value, low.unit)
    elif high.unit.symbol and not low.unit.symbol:
        low = Quantity(low.value, high.unit)
    top = _same(low, high, "Both labels must measure the same thing")
    n = _whole(spaces, "number of spaces", 1000)
    if n == 0 or top.value == low.value:
        raise OperationError("There must be at least one space between two different labels.")
    k = marks.value
    if not 0 <= k <= n:
        raise OperationError(f"The mark must be between 0 and {n} spaces along.")
    u = low.unit
    one = (top.value - low.value) / n
    v = Quantity(low.value + one * k, u)
    say = [f"From {_n(low)} to {_n(top)} is {show(top.value - low.value, u)}, cut into {n} equal space{'' if n == 1 else 's'}. Each space is worth {show(one, u)}.",
           f"The mark is {friendly(k)} space{'' if k == 1 else 's'} along: " + (f"{friendly(k)} lots of {show(one, u)} is {_n(v)}." if low.value == 0 else f"start at {_n(low)} and go {show(one * k, u)} more, to {_n(v)}.")]
    math = [f"({_x(top.value)} − {_x(low.value) if low.value >= 0 else f'({_x(low.value)})'}) ÷ {n} = {_x(one)}", f"{_x(low.value)} + {_x(k)} × {_x(one) if one >= 0 else f'({_x(one)})'} = {_x(v.value)}"]
    return Outcome(v, say=say, math=math, kind="reading a scale",
                   picture={"type": "scale", "look": kind, "low": low.as_json(), "high": top.as_json(), "spaces": n, "marks": approx_text(k, 4), "one": show(one, u), "value": v.as_json()})


# ---- clocks -----------------------------------------------------------------------------------------
_TIME = re.compile(r"^\s*(\d{1,2}):(\d{2})\s*([ap])?\.?\s*(?:m\.?)?\s*$", re.I)


def _minutes(text: str) -> tuple[int, bool]:
    m = _TIME.match(text or "")
    if not m or int(m[2]) > 59 or not 0 <= int(m[1]) <= 23 or (m[3] and not 1 <= int(m[1]) <= 12):
        raise OperationError(f"I can't read \"{text}\" as a time. Write it like 9:05 or 2:30 pm.")
    h = int(m[1])
    if m[3]:
        h = h % 12 + (12 if m[3].lower() == "p" else 0)
    return h * 60 + int(m[2]), bool(m[3]) or h > 12


def _clock(t: int, half: bool = False) -> str:
    h, m = divmod(t % 1440, 60)
    return f"{(h % 12 or 12)}:{m:02d}" + (f" {'pm' if h >= 12 else 'am'}" if half else "")


def elapsed(begins: str = "", ends: str = "", **_: object) -> Outcome:
    a, exact_a = _minutes(begins)
    b, exact_b = _minutes(ends)
    if exact_a != exact_b and b >= 780:  # 9:00 to 14:30
        exact_a = exact_b = True
    if b < a:
        b += 1440 if exact_a or exact_b else 720
    if b < a:
        b += 720
    gap = b - a
    A, B = begins.strip(), ends.strip()
    say = []
    first = -a % 60
    whole, rest = divmod(gap, 60)
    if gap >= 60:
        say.append(f"Go whole hours first: {whole} hour{'' if whole == 1 else 's'} from {A} is {_clock(a + whole * 60)}, which is {whole * 60} minutes.")
        if rest:
            say.append(f"From {_clock(a + whole * 60)} to {B} is {rest} more, {gap} minutes altogether.")
    elif first and first < gap:
        say = [f"From {A} to the next hour, {_clock(a + first)}, is {first} minutes.", f"From {_clock(a + first)} to {B} is {gap - first} more: {gap} minutes altogether."]
    else:
        say = [f"Both times are inside the same hour, so count the minutes from {a % 60} to {(b - 1) % 60 + 1 if gap else b % 60}: {gap} minutes."]
    return Outcome(Quantity(Fraction(gap), parse_unit("min")), say=say, math=[f"{A} → {B} = {gap} min"], kind="time that passed",
                   picture={"type": "clocks", "from": {"hour": a // 60 % 12, "minute": a % 60, "label": A}, "to": {"hour": b // 60 % 12, "minute": b % 60, "label": B}, "gap": f"{gap} min"})


# ---- plots -----------------------------------------------------------------------------------------------
_TESTS = [
    (r"(?:exactly|equal to|equals?|=)", lambda v, a, b: v == a, "exactly {a}"),
    (r"(?:at least|no less than|≥|>=)", lambda v, a, b: v >= a, "{a} or more"),
    (r"(?:at most|no more than|up to|≤|<=)", lambda v, a, b: v <= a, "{a} or less"),
    (r"(?:more|longer|greater|taller|heavier|bigger|higher|above|over)(?: than)?|>", lambda v, a, b: v > a, "more than {a}"),
    (r"(?:less|shorter|smaller|lighter|fewer|lower|below|under)(?: than)?|<", lambda v, a, b: v < a, "less than {a}"),
]
_AMOUNT = r"([+−-]?\d[\d,]*(?: \d+/\d+|/\d+|\.\d+)?)"


def _test(where: str, u: Unit):
    text = " ".join((where or "").lower().split())
    if m := re.match(rf"^(?:from|between) {_AMOUNT}[^\d]*? (?:to|and) {_AMOUNT}\b.*$", text):
        a, b = parse_number(m[1]), parse_number(m[2])
        return (lambda v: a <= v <= b), a, b, f"from {friendly(a)} to {show(b, u)}"
    if m := re.match(rf"^{_AMOUNT}(?: [a-z]+)? or (more|less|longer|shorter|greater|fewer)$", text):
        a = parse_number(m[1])
        up = m[2] in ("more", "longer", "greater")
        return (lambda v: v >= a if up else v <= a), a, a, f"{show(a, u)} or {'more' if up else 'less'}"
    for words, fn, told in _TESTS:
        if m := re.match(rf"^(?:{words}) ?{_AMOUNT}(?: .*)?$", text):
            a = parse_number(m[1])
            return (lambda v, fn=fn: fn(v, a, a)), a, a, told.format(a=show(a, u))
    raise OperationError(f"I can't read \"{where}\". Try exactly 5 1/2, at least 5, more than 7.5, or between 3 and 6.")


def count_where(parts: list[Quantity], where: str = "", **_: object) -> Outcome:
    """How many values in a list or a dot plot fit a rule."""
    first = parts[0]
    fits, a, _b, told = _test(where, first.unit)
    xs = sorted(_same(first, q, "Every value must measure the same thing").value for q in parts)
    yes = [v for v in xs if fits(v)]
    u = first.unit
    say = [f"Each dot is one value. Look for the ones that are {told}."]
    kinds = sorted(set(yes))
    if len(yes) == 1:
        say.append(f"There is just 1, at {show(yes[0], u)}.")
    elif yes:
        say.append(", ".join(f"{yes.count(v)} at {show(v, u)}" for v in kinds) + f": {len(yes)} altogether.")
    else:
        say.append("None of them are, so the count is 0.")
    if a in xs and told.startswith(("more", "less")) and a not in yes:
        say.append(f"The {xs.count(a)} at {show(a, u)} {'is' if xs.count(a) == 1 else 'are'} not counted, because {'it is' if xs.count(a) == 1 else 'they are'} not {told}.")
    return Outcome(Quantity(Fraction(len(yes)), NONE), say=say, math=[" + ".join(str(yes.count(v)) for v in kinds) + f" = {len(yes)}" if len(kinds) > 1 else f"count = {len(yes)}"], kind="counting on a plot",
                   picture={"type": "dots", "values": [approx_text(v, 6) for v in xs], "low": show(xs[0], u), "high": show(xs[-1], u), "find": "count", "marks": [], "chosen": [approx_text(v, 6) for v in kinds], "told": told})


_BOX = {"": "median", "median": "median", "middle": "median", "iqr": "iqr", "interquartile range": "iqr", "range": "range",
        "q1": "q1", "q3": "q3", "first quartile": "q1", "third quartile": "q3", "lower quartile": "q1", "upper quartile": "q3", "low": "low", "least": "low", "minimum": "low", "high": "high", "greatest": "high", "maximum": "high"}


def five_numbers(low: Quantity, q1: Quantity, middle: Quantity, q3: Quantity, high: Quantity, find: str = "", **_: object) -> Outcome:
    """A box plot read by its five marks."""
    want = choose(find, _BOX, "thing to find")
    row = [low, *(_same(low, q, "All five must measure the same thing") for q in (q1, middle, q3, high))]
    vs = [q.value for q in row]
    if vs != sorted(vs):
        raise OperationError("The five marks go from least to greatest: low end, box start, line, box end, high end.")
    u = low.unit
    s = lambda v: show(v, u)  # noqa: E731
    say = [f"The box holds the middle half of the values, from {s(vs[1])} to {s(vs[3])}. The lines reach out to the least, {s(vs[0])}, and the greatest, {s(vs[4])}."]
    if want in ("iqr", "range"):
        a, b = (vs[1], vs[3]) if want == "iqr" else (vs[0], vs[4])
        v = b - a
        say.append(f"{'The length of the box' if want == 'iqr' else 'From end to end'} is {s(b)} − {s(a)} = {s(v)}.")
        math = [f"{_x(b)} − {_x(a) if a >= 0 else f'({_x(a)})'} = {_x(v)}"]
    else:
        i = {"low": 0, "q1": 1, "median": 2, "q3": 3, "high": 4}[want]
        v = vs[i]
        say.append({"low": f"The left end is the least value: {s(v)}.", "q1": f"The box starts at {s(v)}: a quarter of the values are below it.",
                    "median": f"The line inside the box is the median, {s(v)}: half the values are on each side.", "q3": f"The box ends at {s(v)}: a quarter of the values are above it.",
                    "high": f"The right end is the greatest value: {s(v)}."}[want])
        math = [f"{want} = {_x(v)}"]
    names = {"median": "median", "iqr": "length of the box (IQR)", "range": "range", "q1": "first quartile", "q3": "third quartile", "low": "least value", "high": "greatest value"}
    return Outcome(Quantity(v, u), say=say, math=math, kind=f"box plot: {names[want]}",
                   picture={"type": "box_plot", "marks": [{"value": approx_text(q.value, 6), "label": _n(q)} for q in row], "find": want, "result": s(v)})


# ---- two-way tables ------------------------------------------------------------------------------------------
def two_way(parts: list[Quantity], columns: str = "2", find: str = "", **_: object) -> Outcome:
    """A table of counts, read row by row: one cell, a whole row or column, or everyone."""
    try:
        cols = int(columns or 2)
    except ValueError:
        raise OperationError("Say how many columns the table has, like 2.") from None
    if not 1 <= cols <= 8 or len(parts) % cols:
        raise OperationError(f"{len(parts)} numbers don't fill rows of {columns}.")
    vs = [_same(parts[0], q, "Every cell must count the same kind of thing") for q in parts]
    rows = [vs[i:i + cols] for i in range(0, len(vs), cols)]
    m = re.fullmatch(r"(?:row (\d))?[ ,]*(?:col(?:umn)? (\d))?|(total|everyone|all)?", " ".join((find or "total").lower().split()))
    if not m or (m[1] and not 1 <= int(m[1]) <= len(rows)) or (m[2] and not 1 <= int(m[2]) <= cols):
        raise OperationError(f"I can't find \"{find}\" in this table. Try row 1, column 2, row 1 column 2, or total.")
    r, c = (int(m[1]) if m[1] else 0), (int(m[2]) if m[2] else 0)
    chosen = [rows[i][j] for i in range(len(rows)) for j in range(cols) if (not r or i == r - 1) and (not c or j == c - 1)]
    total = Quantity(sum((q.value for q in chosen), Fraction(0)), parts[0].unit)
    listed = " + ".join(_x(q.value) for q in chosen)
    if r and c:
        say = [f"Go along row {r} and down column {c}. Where they cross is the count that belongs to both: {_n(total)}."]
    elif r or c:
        say = [f"Everyone in {f'row {r}' if r else f'column {c}'} is wanted, whichever {'column' if r else 'row'} they are in: {listed} = {_n(total)}."]
    else:
        say = [f"Everyone is in exactly one cell, so add them all: {listed} = {_n(total)}."]
    return Outcome(total, say=say, math=[f"{listed} = {_x(total.value)}"] if len(chosen) > 1 else [f"row {r}, column {c} = {_x(total.value)}"], kind="reading a table",
                   picture={"type": "two_way", "rows": [[_x(q.value) for q in row] for row in rows], "row": r, "column": c, "result": _n(total)})


OPERATIONS = {
    "read_scale": (read_scale, ("low", "high", "spaces", "marks"), ("look",)),
    "elapsed": (elapsed, (), ("begins", "ends")),
    "count_where": (count_where, ("parts",), ("where",)),
    "five_numbers": (five_numbers, ("low", "q1", "middle", "q3", "high"), ("find",)),
    "two_way": (two_way, ("parts",), ("columns", "find")),
}
