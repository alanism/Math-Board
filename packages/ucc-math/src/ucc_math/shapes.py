"""Shapes and coordinates: triangles, circles, solids, slope, and moving points.

π never ends, so an exact decimal answer isn't possible. By default these use 3.14, as school
does, and say so; pi="exact" keeps π in the answer (25π), and any other decimal can be given.
"""

from __future__ import annotations

import re
from fractions import Fraction

from . import expressions as _expr
from .number_sense import _place, nearest
from .numbers import approx_text, friendly, parse_number
from .outcome import Outcome, OperationError, _n, _same, _x, about, choose, worded
from .quantity import Quantity, show
from .surds import plain, power, rounded_root, surd_text, value_of
from .units import NONE, Unit, cube_of, rate_of, square_of


def _length(q: Quantity, what: str) -> Quantity:
    if q.unit.dim not in ("length", "none") or q.unit.symbol == "%":
        raise OperationError(f"The {what} must be a length, like 4 cm, or a plain number.")
    if q.value <= 0:
        raise OperationError(f"The {what} must be more than 0.")
    return q


def _match(a: Quantity, b: Quantity, what: str) -> Quantity:
    return _same(a, _length(b, what), "All the lengths must be measured the same way")


def _squares(unit: Unit) -> Unit:
    if unit.dim == "none":
        return NONE
    sq = square_of(unit)
    if sq is None:
        raise OperationError(f"I can't make square units from {unit.symbol}.")
    return sq


def _cubes(unit: Unit) -> Unit:
    if unit.dim == "none":
        return NONE
    cube = cube_of(unit)
    if cube is None:
        raise OperationError(f"I can't make cubic units from {unit.symbol}.")
    return cube


# ---- flat shapes -------------------------------------------------------------------------
def triangle_area(base: Quantity, height: Quantity, **_: object) -> Outcome:
    base = _length(base, "base")
    h = _match(base, height, "height")
    sq = _squares(base.unit)
    whole, area = Quantity(base.value * h.value, sq), Quantity(base.value * h.value / 2, sq)
    return Outcome(
        area,
        say=[f"A rectangle {_n(base)} by {_n(h)} would be {_n(whole)}.", f"Any triangle with that base and height fills exactly half of it: {_n(area)}."],
        math=[f"{_x(base.value)} × {_x(h.value)} ÷ 2 = {_x(area.value)}"],
        kind="area of a triangle",
        picture={"type": "triangle", "base": base.as_json(), "height": h.as_json(), "area": area.as_json()},
    )


_SIDES = {"": "long", "long": "long", "longest": "long", "hypotenuse": "long", "diagonal": "long", "short": "short", "leg": "short"}


def right_triangle(side: Quantity, other: Quantity, find: str = "", place: str = "", **_: object) -> Outcome:
    """The third side of a right triangle, from the squares on the other two."""
    want = choose(find, _SIDES, "side to find")
    a = _length(side, "first side")
    b = _match(a, other, "second side")
    if want == "short":
        a, b = (a, b) if a.value > b.value else (b, a)
        if a.value == b.value:
            raise OperationError("The longest side must be longer than the other one.")
    u = a.unit
    sq = _squares(u)
    A, B = a.value**2, b.value**2
    C = A + B if want == "long" else A - B
    try:
        root = power(plain(C), Fraction(1, 2))
        exact, simplest = value_of(root), surd_text(root)
    except _expr.ExpressionError:
        exact, simplest = None, ""
    sign, word = ("+", "together cover") if want == "long" else ("−", "leave")
    say = ["In a right triangle, the squares drawn on the two short sides exactly fill the square drawn on the longest side."]
    say.append(f"The squares here are {show(A, sq)} and {show(B, sq)}. They {word} {show(C, sq)}." if want == "long" else
               f"Take the square on the short side from the square on the longest side: {show(A, sq)} − {show(B, sq)} leaves {show(C, sq)}.")
    if exact is not None:
        result: Quantity = Quantity(exact, u)
        say.append(f"A square of {show(C, sq)} has sides of {_n(result)}, because {_expr.x(exact)} × {_expr.x(exact)} = {_expr.x(C)}.")
        last = f"√{_expr.x(C)} = {_expr.x(exact)}"
    else:
        name, step = _place(place or "hundredth")
        result = about(Quantity(rounded_root(C, 2, step), u))
        say.append(f"A square of {show(C, sq)} has sides of {_n(result)}, to the nearest {name}{f'. Exactly, it is {simplest}' if simplest else ''}.")
        last = f"√{_expr.x(C)} ≈ {_expr.x(result.value)}"
    short = [a, b] if want == "long" else [b, result]
    long = result if want == "long" else a
    return Outcome(result, say=say, math=[f"{_expr.x(a.value)}² {sign} {_expr.x(b.value)}² = {_expr.x(C)}", last], kind="right triangle",
                   picture={"type": "right_triangle", "base": short[0].as_json(), "height": short[1].as_json(), "long": long.as_json(), "find": want})


# ---- round things ---------------------------------------------------------------------------
def _pi(pi: str) -> tuple[Fraction | None, str]:
    key = (pi or "3.14").strip().lower()
    if key in ("exact", "π", "pi"):
        return None, "π"
    v = parse_number(key)
    if not Fraction(3) < v < Fraction(16, 5):
        raise OperationError("π is a little more than 3.14. Use 3.14, 22/7, or exact.")
    return v, _expr.f(v) if "/" in key else _x(v)


def _with_pi(times: Fraction, unit: Unit, pi: str) -> tuple[Quantity, str, str]:
    """`times` lots of π, as an answer; how π was written; and a sentence about it."""
    v, name = _pi(pi)
    if v is None:
        near = approx_text(times * Fraction(314159265358979, 10**14), 2)
        words = f"{'' if times == 1 else _expr.f(times)}π{f' {unit.symbol}' if unit.symbol else ''} (about {near})"
        return worded(words), "π", "π never ends, so keeping π in the answer is the exact way to write it."
    q = Quantity(times * v, unit)
    if (q.value * 10**4).denominator != 1:  # more places than an approximate π can support
        q = about(Quantity(nearest(q.value, Fraction(1, 100)), unit))
    return q, name, f"This uses {name} for π. π never ends, so the answer is very close, not perfect."


_CIRCLE = {"": "area", "area": "area", "around": "around", "circumference": "around", "distance around": "around", "perimeter": "around"}


def circle(radius: Quantity, find: str = "", pi: str = "", **_: object) -> Outcome:
    r = _length(radius, "radius")
    want = choose(find, _CIRCLE, "thing to find")
    across = Quantity(2 * r.value, r.unit)
    if want == "area":
        result, name, note = _with_pi(r.value**2, _squares(r.unit), pi)
        say = [f"A square with sides as long as the radius covers {show(r.value**2, _squares(r.unit))}.",
               f"A circle is a little more than 3 of those squares, π of them: {_n(result)}.", note]
        math = [f"{name} × {_x(r.value)}² {_eq(result)}"]
    else:
        result, name, note = _with_pi(2 * r.value, r.unit, pi)
        say = [f"Straight across the middle is {_n(across)}, twice the radius.",
               f"Going all the way round is a little more than 3 of those, π of them: {_n(result)}.", note]
        math = [f"2 × {name} × {_x(r.value)} {_eq(result)}"]
    return Outcome(result, say=say, math=math, kind="area of a circle" if want == "area" else "distance around a circle",
                   picture={"type": "circle", "radius": r.as_json(), "find": want, "result": result.as_json()})


def _eq(q: Quantity) -> str:
    return f"{'≈' if q.text().startswith('about ') else '='} {_plain(q)}"


def _plain(q: Quantity) -> str:
    return q.text().split(" (")[0] if q.as_json()["value"] == q.text().replace("−", "-") and "π" in q.text() else _x(q.value)


# ---- solids -----------------------------------------------------------------------------------
_BOX = {"": "volume", "volume": "volume", "surface": "surface", "surface area": "surface"}


def box(length: Quantity, width: Quantity, height: Quantity, find: str = "", **_: object) -> Outcome:
    a = _length(length, "length")
    b, c = _match(a, width, "width"), _match(a, height, "height")
    want = choose(find, _BOX, "thing to find")
    sq = _squares(a.unit)
    picture = {"type": "solid", "shape": "box", "length": a.as_json(), "width": b.as_json(), "height": c.as_json(), "find": want}
    L, W, H = a.value, b.value, c.value
    if want == "volume":
        cubes = _cubes(a.unit)
        layer = L * W
        v = Quantity(layer * H, cubes)
        cube = f"cubes 1 {a.unit.symbol} on a side" if a.unit.symbol else "unit cubes"
        return Outcome(v, say=[f"Fill it with {cube}. The bottom layer holds {friendly(L)} × {friendly(W)} = {friendly(layer)}.",
                               f"Stack {friendly(H)} layer{'' if H == 1 else 's'} like that: {_n(v)}."],
                       math=[f"{_x(L)} × {_x(W)} × {_x(H)} = {_x(v.value)}"], kind="volume of a box", picture={**picture, "result": v.as_json()})
    faces = [L * W, L * H, W * H]
    s = Quantity(2 * sum(faces), sq)
    return Outcome(s, say=["Unfold the box flat: six rectangles, in three matching pairs.",
                           f"Top and bottom are {show(faces[0], sq)} each, front and back {show(faces[1], sq)} each, the two ends {show(faces[2], sq)} each.",
                           f"Two of each makes {_n(s)}."],
                   math=[f"2 × ({_x(faces[0])} + {_x(faces[1])} + {_x(faces[2])}) = {_x(s.value)}"], kind="surface of a box", picture={**picture, "result": s.as_json()})


_PRISM = {"": "prism", "prism": "prism", "cylinder": "prism", "straight": "prism", "pyramid": "pyramid", "cone": "pyramid", "pointed": "pyramid"}


def prism(base: Quantity, height: Quantity, shape: str = "", **_: object) -> Outcome:
    """Any solid with a flat base of known area: straight up (prism) or up to a point (pyramid)."""
    from .units import side_of
    kind = choose(shape, _PRISM, "shape")
    if base.unit.dim not in ("area", "none") or base.value <= 0:
        raise OperationError("The base must be an area, like 12 cm², or a plain number.")
    edge = side_of(base.unit) if base.unit.dim == "area" else NONE
    if edge is None:
        raise OperationError(f"I can't match a height to {base.unit.symbol}.")
    h = _same(Quantity(Fraction(1), edge), _length(height, "height"), "The base and the height must be measured the same way")
    full = Quantity(base.value * h.value, _cubes(edge))
    say = [f"Going straight up from a base of {_n(base)}, every 1 {edge.symbol or 'unit'} of height holds the same amount: {_n(full)} for {_n(h)}."]
    math = [f"{_x(base.value)} × {_x(h.value)} = {_x(full.value)}"]
    v = full
    if kind == "pyramid":
        v = Quantity(full.value / 3, full.unit)
        say.append(f"Coming to a point, it holds exactly a third of that: {_n(v)}.")
        math.append(f"{_x(full.value)} ÷ 3 = {_x(v.value)}")
    return Outcome(v, say=say, math=math, kind=f"volume of a {kind}",
                   picture={"type": "solid", "shape": kind, "base": base.as_json(), "height": h.as_json(), "find": "volume", "result": v.as_json()})


_ROUND = {"": "cylinder", "cylinder": "cylinder", "can": "cylinder", "cone": "cone"}


def round_solid(radius: Quantity, height: Quantity, shape: str = "", pi: str = "", **_: object) -> Outcome:
    r = _length(radius, "radius")
    h = _match(r, height, "height")
    kind = choose(shape, _ROUND, "shape")
    cubes, sq = _cubes(r.unit), _squares(r.unit)
    floor, name, note = _with_pi(r.value**2, sq, pi)
    full, _name, _note = _with_pi(r.value**2 * h.value, cubes, pi)
    say = [f"The circle at the bottom covers {_n(floor)}.", f"Going straight up {_n(h)}, a cylinder holds {_n(full)}."]
    math = [f"{name} × {_x(r.value)}² × {_x(h.value)} {_eq(full)}"]
    v = full
    if kind == "cone":
        v, _name, _note = _with_pi(r.value**2 * h.value / 3, cubes, pi)
        say.append(f"A cone fits inside that cylinder and holds exactly a third of it: {_n(v)}.")
        math.append(f"{_plain(full)} ÷ 3 {_eq(v)}")
    return Outcome(v, say=[*say, note], math=math, kind=f"volume of a {kind}",
                   picture={"type": "solid", "shape": kind, "radius": r.as_json(), "height": h.as_json(), "find": "volume", "result": v.as_json()})


def sphere(radius: Quantity, pi: str = "", **_: object) -> Outcome:
    r = _length(radius, "radius")
    v, name, note = _with_pi(Fraction(4, 3) * r.value**3, _cubes(r.unit), pi)
    can, _name, _note = _with_pi(2 * r.value**3, _cubes(r.unit), pi)
    return Outcome(v, say=[f"Put the ball in a can that just fits it: as wide as the ball and as tall. The can holds {_n(can)}.",
                           f"Archimedes found that the ball fills exactly two thirds of the can: {_n(v)}.", note],
                   math=[f"4/3 × {name} × {_x(r.value)}³ {_eq(v)}"], kind="volume of a ball",
                   picture={"type": "solid", "shape": "sphere", "radius": r.as_json(), "find": "volume", "result": v.as_json()})


# ---- lines ---------------------------------------------------------------------------------------
_LINE = {"": "slope", "slope": "slope", "rate": "slope", "steepness": "slope", "start": "start", "intercept": "start", "y intercept": "start"}


def slope(x1: Quantity, y1: Quantity, x2: Quantity, y2: Quantity, find: str = "", **_: object) -> Outcome:
    want = choose(find, _LINE, "thing to find")
    b, d = _same(x1, x2, "Both x values must measure the same thing"), _same(y1, y2, "Both y values must measure the same thing")
    if b.value < x1.value:  # read it left to right, whichever point came first
        x1, y1, b, d = Quantity(b.value, x1.unit), Quantity(d.value, y1.unit), x1, y1
    run, rise = b.value - x1.value, d.value - y1.value
    if run == 0:
        raise OperationError("Both points have the same x, so the line goes straight up and has no slope.")
    m = rise / run
    start = Quantity(y1.value - m * x1.value, y1.unit)
    unit = rate_of(y1.unit, x1.unit) if y1.unit.symbol and x1.unit.symbol else NONE
    steep = Quantity(m, unit)
    way = "up" if rise > 0 else "down"
    say = [f"Going from ({_n(x1)}, {_n(y1)}) to ({_n(b)}, {_n(d)}): across {show(run, x1.unit)}, " + (f"{way} {show(abs(rise), y1.unit)}." if rise else "and no change up or down.")]
    say.append(f"Spread evenly, that is {way} {show(abs(m), y1.unit)} for every 1 across. The slope is {_n(steep)}." if rise else "The line is flat: its slope is 0.")
    math = [f"{_x(rise)} ÷ {_expr.x(run)} = {_x(m)}"]
    if m == 1 or m == -1:
        body = "x" if m == 1 else "−x"
    else:
        body = f"({_expr.x(m)})x" if "/" in _x(m) else f"{_expr.x(m)}x"
    s = start.value
    tail = "" if s == 0 else f" {'−' if s < 0 else '+'} {_expr.x(abs(s))}"
    line = f"y = {body}{tail}" if m else f"y = {_expr.x(s)}"
    say.append(f"Step back to x = 0 and the line is at {_n(start)}, so its rule is {line}.")
    if want == "start":
        math.append(f"{_x(y1.value)} − {_expr.x(m) if m >= 0 else f'({_expr.x(m)})'} × {_expr.x(x1.value) if x1.value >= 0 else f'({_expr.x(x1.value)})'} = {_x(s)}")
    math.append(line)
    return Outcome(steep if want == "slope" else start, say=say, math=math, kind="slope of a line" if want == "slope" else "where a line starts",
                   picture={"type": "graph", "curves": [{"points": [[_dot(p), _dot(m * p + s)] for p in (min(x1.value, b.value, 0) - 1, max(x1.value, b.value, 0) + 1)]}],
                            "points": [{"x": _dot(x1.value), "y": _dot(y1.value), "label": f"({_expr.x(x1.value)}, {_expr.x(y1.value)})"},
                                       {"x": _dot(b.value), "y": _dot(d.value), "label": f"({_expr.x(b.value)}, {_expr.x(d.value)})"}], "steps": True})


def _dot(v: Fraction) -> str:
    return approx_text(Fraction(v), 6)


# ---- moving a point ------------------------------------------------------------------------------
_NUM = r"([+-]?\d+(?:\.\d+)?(?:/\d+)?)"


def _moves(move: str):
    """Each move in words, as (sentence, function of a point)."""
    for raw in re.split(r"\s*(?:;|\bthen\b)\s*", move.replace("−", "-").strip()):
        text = " ".join(raw.lower().replace("°", " ").replace(",", " ").split())
        if not text:
            continue
        if m := re.match(rf"^(?:translate|shift|move|slide)(?: by)? \(?{_NUM} {_NUM}\)?$", text):
            dx, dy = parse_number(m.group(1)), parse_number(m.group(2))
            words = " and ".join([*([f"{_expr.x(abs(dx))} {'right' if dx > 0 else 'left'}"] if dx else []), *([f"{_expr.x(abs(dy))} {'up' if dy > 0 else 'down'}"] if dy else [])]) or "nowhere"
            yield f"Slide {words}: add {_expr.x(dx)} to x and {_expr.x(dy)} to y", lambda p, dx=dx, dy=dy: (p[0] + dx, p[1] + dy)
        elif m := re.match(r"^(?:reflect|flip)(?: (?:across|over|in))?(?: the)?(?: line)? (x-axis|x axis|y-axis|y axis|y ?= ?x|y ?= ?-x)$", text):
            line = m.group(1).replace(" ", "").replace("-axis", "axis")
            yield {
                "xaxis": ("Flip over the x-axis: x stays and y changes sign", lambda p: (p[0], -p[1])),
                "yaxis": ("Flip over the y-axis: y stays and x changes sign", lambda p: (-p[0], p[1])),
                "y=x": ("Flip over the line y = x: x and y swap places", lambda p: (p[1], p[0])),
                "y=-x": ("Flip over the line y = −x: x and y swap places and both change sign", lambda p: (-p[1], -p[0])),
            }[line]
        elif m := re.match(r"^(?:rotate|turn)(?: by)? (90|180|270)(?: degrees?)?(?: (clockwise|cw|counterclockwise|anticlockwise|ccw))?(?: about the origin)?$", text):
            if not m.group(2) and m.group(1) != "180":
                raise OperationError("Say which way to turn: clockwise or counterclockwise.")
            quarter = int(m.group(1)) // 90
            if m.group(2) in ("clockwise", "cw"):
                quarter = (4 - quarter) % 4
            yield {
                1: ("Turn a quarter turn counterclockwise: (x, y) goes to (−y, x)", lambda p: (-p[1], p[0])),
                2: ("Turn half way round: both x and y change sign", lambda p: (-p[0], -p[1])),
                3: ("Turn a quarter turn clockwise: (x, y) goes to (y, −x)", lambda p: (p[1], -p[0])),
            }[quarter]
        elif m := re.match(rf"^(?:dilate|scale|stretch)(?: by)? {_NUM}$", text):
            k = parse_number(m.group(1))
            yield f"Scale from the origin: multiply x and y by {_expr.x(k)}", lambda p, k=k: (p[0] * k, p[1] * k)
        else:
            raise OperationError(f"I can't do the move \"{raw}\". Try translate 2 -1, reflect x-axis, reflect y = x, rotate 90 clockwise, or dilate 0.5.")


def move_point(x: Quantity, y: Quantity, move: str = "", **_: object) -> Outcome:
    if any(q.unit.dim not in ("none", "count") for q in (x, y)):
        raise OperationError("A point on a grid needs plain numbers.")
    pts = [(x.value, y.value)]
    show_pt = lambda p: f"({_expr.x(p[0])}, {_expr.x(p[1])})"  # noqa: E731
    say = []
    for words, fn in _moves(move):
        pts.append(fn(pts[-1]))
        say.append(f"{words}. {show_pt(pts[-2])} goes to {show_pt(pts[-1])}.")
        if len(pts) > 9:
            raise OperationError("That's more than 8 moves; do them in two steps.")
    if len(pts) == 1:
        raise OperationError("Say how to move the point, like translate 2 -1 or rotate 90 clockwise.")
    return Outcome(worded(show_pt(pts[-1])), say=say, math=[" → ".join(show_pt(p) for p in pts)], kind="moving a point",
                   picture={"type": "graph", "curves": [], "path": True,
                            "points": [{"x": _dot(p[0]), "y": _dot(p[1]), "label": show_pt(p), "answer": i > 0} for i, p in enumerate(pts)]})


OPERATIONS = {
    "triangle_area": (triangle_area, ("base", "height"), ()),
    "right_triangle": (right_triangle, ("side", "other"), ("find", "place")),
    "circle": (circle, ("radius",), ("find", "pi")),
    "box": (box, ("length", "width", "height"), ("find",)),
    "prism": (prism, ("base", "height"), ("shape",)),
    "round_solid": (round_solid, ("radius", "height"), ("shape", "pi")),
    "sphere": (sphere, ("radius",), ("pi",)),
    "slope": (slope, ("x1", "y1", "x2", "y2"), ("find",)),
    "move_point": (move_point, ("x", "y"), ("move",)),
}
