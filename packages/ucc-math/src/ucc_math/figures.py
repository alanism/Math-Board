"""Shapes worked backwards and angles: a missing side, height or radius, angle rules, nets, corners."""

from __future__ import annotations

import re
from fractions import Fraction

from . import expressions as _expr
from .number_sense import nearest
from .numbers import approx_text, friendly
from .outcome import Outcome, OperationError, _n, _same, _x, about, choose, worded
from .quantity import Quantity, show
from .shapes import _cubes, _dot, _length, _match, _pi, _squares
from .surds import rounded_root
from .units import NONE, parse_unit, side_of


# ---- the way round ---------------------------------------------------------------------------------------
def rectangle_around(length: Quantity, width: Quantity, **_: object) -> Outcome:
    a = _length(length, "length")
    b = _match(a, width, "width")
    half = Quantity(a.value + b.value, a.unit)
    all_ = Quantity(2 * half.value, a.unit)
    return Outcome(all_, say=[f"Walk along one long side and one short side: {_n(a)} + {_n(b)} = {_n(half)}. That is half way round.", f"The other two sides match, so all the way round is twice that: {_n(all_)}."],
                   math=[f"2 × ({_x(a.value)} + {_x(b.value)}) = {_x(all_.value)}"], kind="distance around a rectangle",
                   picture={"type": "around", "length": a.as_json(), "width": b.as_json(), "around": all_.as_json(), "find": "around"})


def side_from_around(around: Quantity, side: Quantity, **_: object) -> Outcome:
    p = _length(around, "distance around")
    a = _match(p, side, "side")
    rest = p.value - 2 * a.value
    if rest <= 0:
        raise OperationError("Two of that side already use up the whole distance around.")
    b = Quantity(rest / 2, p.unit)
    return Outcome(b, say=[f"Two sides are {_n(a)} each, which uses {show(2 * a.value, p.unit)} of the {_n(p)}.", f"The {show(rest, p.unit)} left is shared by the other two sides: {_n(b)} each."],
                   math=[f"{_x(p.value)} − 2 × {_x(a.value)} = {_x(rest)}", f"{_x(rest)} ÷ 2 = {_x(b.value)}"], kind="missing side of a rectangle",
                   picture={"type": "around", "length": a.as_json(), "width": b.as_json(), "around": p.as_json(), "find": "width"})


# ---- solids backwards ----------------------------------------------------------------------------------------
_STRAIGHT = {"": "prism", "prism": "prism", "box": "prism", "cylinder": "cylinder", "pyramid": "pyramid", "cone": "cone"}


def find_height(volume: Quantity, base: Quantity, shape: str = "", **_: object) -> Outcome:
    """How tall a solid is, from what it holds and the area of its base."""
    kind = choose(shape, _STRAIGHT, "shape")
    if volume.unit.dim not in ("volume", "none") or base.unit.dim not in ("area", "none") or volume.value <= 0 or base.value <= 0:
        raise OperationError("Give a volume, like 60 cm³, and the area of the base, like 12 cm².")
    if (volume.unit.dim == "none") != (base.unit.dim == "none"):
        raise OperationError("Give both the volume and the base with units, or both without.")
    edge = NONE
    if base.unit.dim == "area":
        edge = side_of(base.unit)
        if edge is None:
            raise OperationError(f"I can't match a height to {base.unit.symbol}.")
        volume = _same(Quantity(Fraction(1), _cubes(edge)), volume, "The volume and the base must be measured the same way")
    pointed = kind in ("pyramid", "cone")
    full = Quantity(volume.value * (3 if pointed else 1), volume.unit)
    exact = full.value / base.value
    h = Quantity(exact, edge)
    say = []
    if pointed:
        say.append(f"A {kind} holds a third of the straight-sided solid with the same base and height, so that one would hold 3 × {_n(volume)} = {_n(full)}.")
    say.append(f"Each 1 {edge.symbol or 'unit'} of height holds {show(base.value, volume.unit)}, as much as the base covers.")
    say.append(f"{_n(full)} ÷ {show(base.value, volume.unit)} = {friendly(exact)}, so it is {_n(h)} tall.")
    math = ([f"3 × {_x(volume.value)} = {_x(full.value)}"] if pointed else []) + [f"{_x(full.value)} ÷ {_x(base.value)} = {_x(exact)}"]
    return Outcome(h, say=say, math=math, kind="height from a volume",
                   picture={"type": "solid", "shape": "prism" if kind == "prism" else kind, "base": base.as_json(), "height": h.as_json(), "find": "height", "result": volume.as_json()})


_GIVEN = {"": "around", "around": "around", "circumference": "around", "area": "area"}
_SIZE = {"": "radius", "radius": "radius", "across": "across", "diameter": "across"}


def circle_size(given: Quantity, known: str = "", find: str = "", pi: str = "", **_: object) -> Outcome:
    """The radius or the diameter, from the distance around or the area."""
    what, want = choose(known, _GIVEN, "thing given"), choose(find, _SIZE, "thing to find")
    v, name = _pi(pi)
    v = v or Fraction(314159265358979, 10**14)
    if given.value <= 0:
        raise OperationError("That must be more than 0.")
    if what == "around":
        c = _length(given, "distance around")
        u, across = c.unit, c.value / v
        r = across / 2
        rounded = not ((across * 10**4).denominator == 1)
        if rounded:
            across, r = nearest(across, Fraction(1, 100)), nearest(r, Fraction(1, 100))
        say = [f"All the way round is π times straight across, so straight across is {_n(c)} ÷ {name} = {'about ' if rounded else ''}{show(across, u)}."]
        math = [f"{_x(c.value)} ÷ {name} {'≈' if rounded else '='} {_x(across)}"]
    else:
        if given.unit.dim not in ("area", "none"):
            raise OperationError("The area should be in square units, like 78.5 cm².")
        u = side_of(given.unit) if given.unit.dim == "area" else NONE
        if u is None:
            raise OperationError(f"I can't take a side from {given.unit.symbol}.")
        sq = given.value / v
        r = rounded_root(sq, 2, Fraction(1, 100))
        rounded = r * r != sq
        across = 2 * r
        shown = friendly(sq) if (sq * 10**4).denominator == 1 else f"about {approx_text(sq, 2)}"
        say = [f"The area is π squares, each as wide as the radius. One of those squares is {_n(given)} ÷ {name} = {shown}.", f"A square that size has sides of {'about ' if rounded else ''}{show(r, u)}: that is the radius."]
        math = [f"{_x(given.value)} ÷ {name} {'≈' if 'about' in shown else '='} {shown.replace('about ', '')}", f"√{shown.replace('about ', '')} {'≈' if rounded else '='} {_x(r)}"]
    if want == "radius" and what == "around":
        say.append(f"The radius is half of that: {'about ' if rounded else ''}{show(r, u)}.")
        math.append(f"{_x(across)} ÷ 2 {'≈' if rounded else '='} {_x(r)}")
    if want == "across" and what == "area":
        say.append(f"Straight across is twice that: {'about ' if rounded else ''}{show(across, u)}.")
    result = Quantity(r if want == "radius" else across, u)
    return Outcome(about(result) if rounded else result, say=say, math=math, kind="size of a circle",
                   picture={"type": "circle", "radius": Quantity(r, u).as_json(), "find": want, "given": given.as_json(), "known": what, "result": result.as_json()})


def prism_surface(base: Quantity, around: Quantity, height: Quantity, **_: object) -> Outcome:
    """The surface of any straight solid: two ends and a band wrapped round them."""
    p = _length(around, "distance around the base")
    h = _match(p, height, "height")
    sq = _squares(p.unit)
    if base.unit.dim not in ("area", "none") or base.value <= 0:
        raise OperationError("The base must be an area, like 6 in², or a plain number.")
    end = _same(Quantity(Fraction(1), sq), base, "The base and the lengths must be measured the same way")
    ends, band = Quantity(2 * end.value, sq), Quantity(p.value * h.value, sq)
    all_ = Quantity(ends.value + band.value, sq)
    return Outcome(all_, say=[f"Unfold it. The two ends are the same shape, {_n(end)} each: {_n(ends)}.", f"The sides unroll into one long rectangle. It is as long as the way round the end, {_n(p)}, and {_n(h)} high: {_n(band)}.", f"Together that covers {_n(all_)}."],
                   math=[f"2 × {_x(end.value)} = {_x(ends.value)}", f"{_x(p.value)} × {_x(h.value)} = {_x(band.value)}", f"{_x(ends.value)} + {_x(band.value)} = {_x(all_.value)}"], kind="surface of a prism",
                   picture={"type": "net", "base": end.as_json(), "around": p.as_json(), "height": h.as_json(), "band": band.as_json(), "result": all_.as_json()})


# ---- angles ------------------------------------------------------------------------------------------------------
_RULES = {"triangle": "triangle", "straight": "straight", "straight line": "straight", "linear pair": "straight", "supplementary": "straight", "same side": "straight", "right": "right", "right angle": "right", "complementary": "right",
          "vertical": "equal", "equal": "equal", "opposite": "equal", "corresponding": "equal", "alternate": "equal", "parallel": "equal", "matching": "equal",
          "point": "point", "around a point": "point", "full turn": "point", "quadrilateral": "four", "four sides": "four"}
_SUMS = {"triangle": (180, "The three angles of any triangle make a straight line when they are put side by side: 180°."), "straight": (180, "Side by side they make a straight line, half a full turn: 180°."),
         "right": (90, "Together they make a square corner: 90°."), "point": (360, "Together they go all the way round a point: 360°."), "four": (360, "A four-sided shape cuts into two triangles, so its angles make 2 × 180° = 360°.")}


def angles(angles: str = "", rule: str = "", find: str = "", **_: object) -> Outcome:
    """Angles that belong together: some known, or written with a letter, and one to find."""
    kind = choose(rule, _RULES, "angle rule")
    texts = [t.replace("°", "").strip() for t in angles.split(";") if t.strip()]
    if not 2 <= len(texts) <= 6:
        raise OperationError("Give 2 to 6 angles with ; between them and ? for the one to find, like 35; 95; ?.")
    if texts.count("?") > 1:
        raise OperationError("Only one angle can be the ?.")
    if kind == "equal" and len(texts) != 2 or kind == "triangle" and len(texts) != 3 or kind == "four" and len(texts) != 4:
        raise OperationError(f"That rule is about {'two' if kind == 'equal' else 'three' if kind == 'triangle' else 'four'} angles.")
    try:
        used = sorted({t.text for text in texts if text != "?" for t in _expr.tokens(text, True) if t.kind == "var"})
        if len(used) > 1 or used and "?" in texts:
            raise OperationError("Use one letter, or one ?, for what isn't known.")
        if not used and "?" not in texts:
            raise OperationError("Put a ? where the missing angle goes.")
        var = used[0] if used else "?"
        lins = [_expr.Lin(Fraction(1), Fraction(0)) if t == "?" else _expr._lin(_expr.parse(t, True), var) for t in texts]
    except _expr.ExpressionError as err:
        raise OperationError(str(err)) from None
    deg = lambda v: f"{friendly(v)}°"  # noqa: E731
    if kind == "equal":
        a, b = lins[0].a - lins[1].a, lins[1].b - lins[0].b
        say = ["These two angles are the same turn between the same two directions, so they are equal."]
        line = f"{texts[0]} = {texts[1]}"
    else:
        total, why = _SUMS[kind]
        a, b = sum((q.a for q in lins), Fraction(0)), total - sum((q.b for q in lins), Fraction(0))
        say = [why]
        line = " + ".join(t if re.fullmatch(r"[\w.?]+", t) else f"({t})" for t in texts) + f" = {total}"
    if a == 0:
        raise OperationError("These don't pin the angle down. Check how they're written.")
    if a < 0:
        a, b = -a, -b
    v = b / a
    sizes = [q.a * v + q.b for q in lins]
    if any(not 0 < s < 360 for s in sizes):
        raise OperationError("That would make an angle of 0 or less, so these can't go together like that.")
    if var == "?":
        i = texts.index("?")
        say.append(f"The missing angle is {deg(v)}." if kind == "equal" else f"The ones we know make {deg(total - v)}, so the missing one is {total}° − {deg(total - v)} = {deg(v)}.")
    else:
        shown = _expr.lin_text(_expr.Lin(a, Fraction(0)), var)
        say.append(f"So {line}. Gather the {var}'s on one side and the plain numbers on the other: {shown} = {_expr.x(b)}, which makes {var} = {_expr.x(v)}." if a != 1 else f"So {line}, which makes {var} = {_expr.x(v)}.")
        key = " ".join(find.lower().split())
        words = {"": 0, "first": 0, "second": 1, "third": 2, "fourth": 3, **{str(k + 1): k for k in range(6)}}
        if key == var or key == "letter":
            i = -1
        elif key in words and words[key] < len(texts):
            i = words[key]
        else:
            raise OperationError(f"I don't know which angle \"{find}\" is. Try first, second, or {var}.")
        say.append("Put that back in: " + ", ".join(f"{t} is {deg(s)}" for t, s in zip(texts, sizes)) + ".")
    result = Quantity(v if i < 0 else sizes[i], NONE)
    if i >= 0:
        result = Quantity(sizes[i], parse_unit("°"))
    return Outcome(result, say=say, math=[line, f"{var} = {_x(v)}"], kind="angles that go together",
                   picture={"type": "angles", "rule": kind, "parts": [{"text": t if t == "?" or used and not re.fullmatch(r"[\d.]+", t) else f"{t}°", "size": approx_text(s, 4), "answer": k == i or t == "?" or bool(used)} for k, (t, s) in enumerate(zip(texts, sizes))]})


_RATIOS = {"sin": ("sin", "opposite", "hypotenuse"), "cos": ("cos", "adjacent", "hypotenuse"), "tan": ("tan", "opposite", "adjacent")}


def trig_ratio(opposite: Quantity, adjacent: Quantity, hypotenuse: Quantity, find: str = "sin", **_: object) -> Outcome:
    name, top, bottom = _RATIOS[choose(find, {"": "sin", "sin": "sin", "sine": "sin", "cos": "cos", "cosine": "cos", "tan": "tan", "tangent": "tan"}, "ratio")]
    o = _length(opposite, "side across from the angle")
    sides = {"opposite": o, "adjacent": _match(o, adjacent, "side next to the angle"), "hypotenuse": _match(o, hypotenuse, "longest side")}
    squares = o.value**2 + sides["adjacent"].value ** 2
    if abs(squares - sides["hypotenuse"].value ** 2) > squares / 100:
        raise OperationError("Those three sides don't make a right triangle. The longest one goes in hypotenuse.")
    where = {"opposite": "across from the angle", "adjacent": "next to the angle", "hypotenuse": "the longest side"}
    v = sides[top].value / sides[bottom].value
    raw = f"{_x(sides[top].value)}/{_x(sides[bottom].value)}"
    say = [f"From the angle's corner: {_n(o)} is across from it, {_n(sides['adjacent'])} is next to it, and {_n(sides['hypotenuse'])} is the longest side.",
           f"{name} compares the side {where[top]} with {'the side ' if bottom != 'hypotenuse' else ''}{where[bottom]}: {_x(sides[top].value)} ÷ {_x(sides[bottom].value)} = {friendly(v)}.",
           "Every right triangle with this angle has the same answer, whatever its size."]
    return Outcome(Quantity(v, NONE), say=say, math=[f"{name} θ = {raw}" + (f" = {_x(v)}" if _x(v) != raw else "")], kind=f"{name} of an angle",
                   picture={"type": "right_triangle", "base": sides["adjacent"].as_json(), "height": o.as_json(), "long": sides["hypotenuse"].as_json(), "find": "ratio", "use": [top, bottom], "ratio": f"{name} θ", "result": friendly(v)})


# ---- the grid -----------------------------------------------------------------------------------------------------------
def _point(*qs: Quantity) -> None:
    if any(q.unit.dim not in ("none", "count") for q in qs):
        raise OperationError("A point on a grid needs plain numbers.")


def fourth_corner(x1: Quantity, y1: Quantity, x2: Quantity, y2: Quantity, x3: Quantity, y3: Quantity, find: str = "", **_: object) -> Outcome:
    """The last corner of a rectangle or parallelogram, from the other three in order round the shape."""
    _point(x1, y1, x2, y2, x3, y3)
    want = choose(find, {"": "point", "point": "point", "x": "x", "y": "y"}, "thing to find")
    a, b, c = ((p.value, q.value) for p, q in ((x1, y1), (x2, y2), (x3, y3)))
    d = (a[0] + c[0] - b[0], a[1] + c[1] - b[1])
    if (b[0] - a[0]) * (c[1] - a[1]) == (b[1] - a[1]) * (c[0] - a[0]):
        raise OperationError("Those three points are in a line, so they aren't corners.")
    pt = lambda p: f"({_expr.x(p[0])}, {_expr.x(p[1])})"  # noqa: E731
    dx, dy = a[0] - b[0], a[1] - b[1]
    go = " and ".join([*([f"{_expr.x(abs(dx))} {'right' if dx > 0 else 'left'}"] if dx else []), *([f"{_expr.x(abs(dy))} {'up' if dy > 0 else 'down'}"] if dy else [])])
    say = [f"Opposite sides match. Going from {pt(b)} to {pt(a)} is {go}.", f"The side across from it makes the same move, starting at {pt(c)}: it lands on {pt(d)}."]
    result = worded(pt(d)) if want == "point" else Quantity(d[0] if want == "x" else d[1], NONE)
    dots = [{"x": _dot(p[0]), "y": _dot(p[1]), "label": pt(p), "answer": i == 3} for i, p in enumerate((a, b, c, d))]
    return Outcome(result, say=say, math=[f"({_expr.x(a[0])} + {_expr.x(c[0])} − {_expr.x(b[0]) if b[0] >= 0 else f'({_expr.x(b[0])})'}, {_expr.x(a[1])} + {_expr.x(c[1])} − {_expr.x(b[1]) if b[1] >= 0 else f'({_expr.x(b[1])})'}) = {pt(d)}"],
                   kind="the last corner", picture={"type": "graph", "curves": [], "path": True, "closed": True, "points": dots})


_QUARTERS = {(1, 1): (1, "right of 0 and above it"), (-1, 1): (2, "left of 0 and above it"), (-1, -1): (3, "left of 0 and below it"), (1, -1): (4, "right of 0 and below it")}


def quadrant(x: Quantity, y: Quantity, **_: object) -> Outcome:
    _point(x, y)
    if x.value == 0 or y.value == 0:
        raise OperationError("This point sits on an axis, so it isn't in any quadrant.")
    n, words = _QUARTERS[(1 if x.value > 0 else -1, 1 if y.value > 0 else -1)]
    label = f"({_expr.x(x.value)}, {_expr.x(y.value)})"
    return Outcome(Quantity(Fraction(n), NONE),
                   say=[f"The first number says how far across, the second how far up. {label} is {words}.", f"The quarters are numbered from the top right, going counterclockwise: 1 top right, 2 top left, 3 bottom left, 4 bottom right. This is quadrant {n} ({['I', 'II', 'III', 'IV'][n - 1]})."],
                   math=[f"{label} → quadrant {n}"], kind="which quarter of the grid",
                   picture={"type": "graph", "curves": [], "path": True, "quarters": True, "points": [{"x": _dot(x.value), "y": _dot(y.value), "label": label}]})


OPERATIONS = {
    "rectangle_around": (rectangle_around, ("length", "width"), ()),
    "side_from_around": (side_from_around, ("around", "side"), ()),
    "find_height": (find_height, ("volume", "base"), ("shape",)),
    "circle_size": (circle_size, ("given",), ("known", "find", "pi")),
    "prism_surface": (prism_surface, ("base", "around", "height"), ()),
    "angles": (angles, (), ("angles", "rule", "find")),
    "trig_ratio": (trig_ratio, ("opposite", "adjacent", "hypotenuse"), ("find",)),
    "fourth_corner": (fourth_corner, ("x1", "y1", "x2", "y2", "x3", "y3"), ("find",)),
    "quadrant": (quadrant, ("x", "y"), ()),
}
