"""Expressions with letters: tidy, factor, complete the square, inequalities, quadratics, systems.

An expression is kept as exact terms ({x²: 3, x: -5, plain: 2}), so two expressions are the
same exactly when their terms are. Every factoring is multiplied back out before it's returned.
"""

from __future__ import annotations

import re
from dataclasses import replace
from fractions import Fraction
from math import gcd, isqrt, lcm

from . import expressions as _expr
from .expressions import MAX_POWER, ExpressionError, Node, f, parse, show, x
from .numbers import approx_text
from .outcome import Outcome, OperationError, worded
from .quantity import Quantity
from .surds import Surd, approx, multiply as s_times, plain, plus as s_plus, power as s_power, surd_text, value_of
from .units import NONE

Term = tuple[tuple[str, int], ...]  # (("x", 2), ("y", 1)) for x²y; () for a plain number
Poly = dict[Term, Fraction]

MAX_TERMS = 60
_UP = str.maketrans("0123456789-", "⁰¹²³⁴⁵⁶⁷⁸⁹⁻")


# ---- terms -------------------------------------------------------------------------------
def _add(a: Poly, b: Poly, sign: int = 1) -> Poly:
    out = dict(a)
    for t, c in b.items():
        out[t] = _expr._check(out.get(t, Fraction(0)) + sign * c)
    return {t: c for t, c in out.items() if c}


def _mul(a: Poly, b: Poly) -> Poly:
    out: Poly = {}
    for ta, ca in a.items():
        for tb, cb in b.items():
            powers = dict(ta)
            for v, e in tb:
                powers[v] = powers.get(v, 0) + e
            t = tuple(sorted(powers.items()))
            out[t] = _expr._check(out.get(t, Fraction(0)) + ca * cb)
    if len(out) > MAX_TERMS:
        raise ExpressionError("This opens out into too many pieces to show.")
    return {t: c for t, c in out.items() if c}


def _const(p: Poly) -> Fraction | None:
    return Fraction(0) if not p else p[()] if set(p) == {()} else None


def _poly(n: Node) -> Poly:
    if n.op == "num":
        return {(): n.value} if n.value else {}  # type: ignore[dict-item]
    if n.op == "var":
        return {((n.text, 1),): Fraction(1)}
    if n.op == "neg":
        return _mul({(): Fraction(-1)}, _poly(n.left))  # type: ignore[arg-type]
    if n.op == "root":
        raise ExpressionError("I can't tidy an expression with a root in it.")
    a, b = _poly(n.left), _poly(n.right)  # type: ignore[arg-type]
    if n.op in "+-":
        return _add(a, b, 1 if n.op == "+" else -1)
    if n.op == "×":
        return _mul(a, b)
    c = _const(b)
    if n.op == "÷":
        if c is None:
            raise ExpressionError("I can't divide by a letter here.")
        if c == 0:
            raise ExpressionError("You can't divide by 0.")
        return _mul(a, {(): 1 / c})
    if c is None or c.denominator != 1 or not 0 <= c <= MAX_POWER:
        raise ExpressionError(f"Powers must be whole numbers from 0 to {MAX_POWER} here.")
    out: Poly = {(): Fraction(1)}
    for _ in range(int(c)):
        out = _mul(out, a)
    return out


def _degree(t: Term) -> int:
    return sum(e for _, e in t)


def _order(t: Term):
    return (-_degree(t), [(v, -e) for v, e in t])


def _term_text(t: Term, c: Fraction, num) -> str:
    """The size of a term, without its sign: 3x², (2/3)x, y, 7."""
    letters = "".join(v + (str(e).translate(_UP) if e != 1 else "") for v, e in t)
    size = num(abs(c))
    if not letters:
        return size
    return letters if abs(c) == 1 else f"({size}){letters}" if "/" in size else size + letters


def poly_text(p: Poly, num=f) -> str:
    out = ""
    for t in sorted(p, key=_order):
        c = p[t]
        out += (("−" if c < 0 else "") if not out else " − " if c < 0 else " + ") + _term_text(t, c, num)
    return out or "0"


def _num_for(text: str):
    return x if "." in text else f  # decimals stay decimals; otherwise fractions, as taught


def _right_side(text: str) -> str:
    """"f(x) = x² − 4" and "y = 2x + 5" name an expression; take the expression."""
    if text.count("=") == 1 and re.match(r"^\s*(?:[A-Za-z]\s*\(\s*[A-Za-z]\s*\)|[A-Za-z])\s*=", text):
        return text.split("=")[1]
    return text


def _guarded(fn):
    """Refusals from the parser become refusals of the operation."""
    def run(**kwargs: object) -> Outcome:
        try:
            return fn(**kwargs)
        except ExpressionError as err:
            raise OperationError(str(err)) from None
    run.__name__ = fn.__name__
    run.__doc__ = fn.__doc__
    return run


# ---- tidy ----------------------------------------------------------------------------------
def _area_model(rows: Poly, cols: Poly, num) -> dict | None:
    """(x + 3)(2x − 1) as a rectangle cut into pieces: one product per piece."""
    if not (1 <= len(rows) <= 4 and 1 <= len(cols) <= 4) or len(rows) * len(cols) < 2:
        return None
    r, c = sorted(rows, key=_order), sorted(cols, key=_order)
    return {"type": "area_model", "rows": [poly_text({t: rows[t]}, num) for t in r], "cols": [poly_text({t: cols[t]}, num) for t in c],
            "cells": [[poly_text(_mul({a: rows[a]}, {b: cols[b]}), num) for b in c] for a in r]}


def _lines_picture(expr: str, say: list[str], value: str) -> dict:
    return {"type": "arithmetic", "expr": expr, "lines": [s for s in say if "=" in s], "value": value}


@_guarded
def simplify(expr: str = "", **_: object) -> Outcome:
    text = _right_side(expr)
    tree, num = parse(text, True), _num_for(text)
    out = _poly(tree)
    say: list[str] = []
    pieces: list[Poly] = []

    def collect(n: Node, sign: int) -> None:
        if n.op in "+-":
            collect(n.left, sign)  # type: ignore[arg-type]
            collect(n.right, sign if n.op == "+" else -sign)  # type: ignore[arg-type]
            return
        if n.op == "neg":
            collect(n.left, -sign)  # type: ignore[arg-type]
            return
        p = _poly(n)
        if n.op in "×÷^" and _has_sum(n):
            say.append(f"Open the brackets: {_close(show(n))} = {poly_text(p, num)}.")
        pieces.append(_mul({(): Fraction(sign)}, p))

    collect(tree, 1)
    for t in sorted({t for p in pieces for t in p}, key=_order):
        same = [p[t] for p in pieces if t in p]
        if len(same) > 1:
            total = poly_text({t: sum(same)} if sum(same) else {}, num)
            line = "".join((("−" if c < 0 else "") if i == 0 else " − " if c < 0 else " + ") + _term_text(t, c, num) for i, c in enumerate(same))
            name = "plain numbers" if not t else _term_text(t, Fraction(1), num) + " pieces"
            say.append(f"Put the {name} together: {line} = {total}.")
    answer = poly_text(out, num)
    say.append(f"Altogether: {answer}." if say else f"{answer} is already as tidy as it gets.")
    c = _const(out)
    picture = None
    if tree.op == "×":
        picture = _area_model(_poly(tree.left), _poly(tree.right), num)  # type: ignore[arg-type]
    return Outcome(Quantity(c, NONE) if c is not None else worded(answer), say=say, math=[f"{_close(show(tree))} = {answer}"],
                   kind="tidying an expression", picture={**picture, "total": answer} if picture else _lines_picture(text.strip(), say, answer))


def _has_sum(n: Node | None) -> bool:
    return n is not None and (n.op in "+-" or _has_sum(n.left) or _has_sum(n.right))


def _close(text: str) -> str:
    """2 × (x + 1) as it's written on a worksheet: 2(x + 1); x ^ 2 as x²."""
    text = re.sub(r" \^ (\d+)", lambda m: m.group(1).translate(_UP), text)
    text = re.sub(r"(?<=[\w)⁰¹²³⁴⁵⁶⁷⁸⁹]) × (?=\()", "", text)
    return re.sub(r"(?<=\d) × (?=[A-Za-z])", "", text)


# ---- one letter ------------------------------------------------------------------------------
def _letters(p: Poly) -> list[str]:
    return sorted({v for t in p for v, _ in t})


def _coefs(p: Poly, var: str) -> list[Fraction]:
    """[plain, x, x², ...]"""
    top = max((_degree(t) for t in p), default=0)
    return [p.get(((var, k),) if k else (), Fraction(0)) for k in range(top + 1)]


def _from_coefs(cs: list[Fraction], var: str) -> Poly:
    return {(((var, k),) if k else ()): c for k, c in enumerate(cs) if c}


def _divide_out(cs: list[Fraction], root: Fraction) -> list[Fraction] | None:
    """Divide by (qx − p) where root = p/q; None if it doesn't go exactly."""
    q, p = root.denominator, root.numerator
    out = [Fraction(0)] * (len(cs) - 1)
    carry = Fraction(0)
    for k in range(len(cs) - 1, 0, -1):
        out[k - 1] = (cs[k] + carry) / q
        carry = out[k - 1] * p
    return out if cs[0] + carry == 0 else None


def _divisors(n: int) -> list[int]:
    n = abs(n)
    if n > 1_000_000:
        raise ExpressionError("The numbers here are too big to factor by hand.")
    small = [d for d in range(1, isqrt(n) + 1) if n % d == 0]
    return sorted({*small, *(n // d for d in small)})


def _split(cs: list[Fraction]) -> tuple[list[list[Fraction]], list[Fraction]]:
    """All the factors like (2x − 3) with whole numbers, and what is left."""
    found: list[list[Fraction]] = []
    while len(cs) > 2:
        root = next((r for q in _divisors(int(cs[-1])) for p in _divisors(int(cs[0])) for r in (Fraction(p, q), Fraction(-p, q))
                     if _divide_out(cs, r) is not None), None) if cs[0] else Fraction(0)
        if root is None:
            break
        cs = _divide_out(cs, root)  # type: ignore[assignment]
        found.append([Fraction(-root.numerator), Fraction(root.denominator)])
    return found, cs


@_guarded
def factor(expr: str = "", **_: object) -> Outcome:
    text = _right_side(expr)
    tree = parse(text, True)
    whole = _poly(tree)
    if not _letters(whole):
        raise ExpressionError("There's no letter in this. For the factors of a number, use factors.")
    start = poly_text(whole)
    bottoms = lcm(*(c.denominator for c in whole.values()))
    tops = gcd(*(int(c * bottoms) for c in whole.values()))
    lead = whole[min(whole, key=_order)]
    common_n = Fraction(tops, bottoms) * (-1 if lead < 0 else 1)
    shared = {v: min(dict(t).get(v, 0) for t in whole) for v in _letters(whole)}
    common_t: Term = tuple((v, e) for v, e in sorted(shared.items()) if e)
    inside = {tuple((v, e - shared.get(v, 0)) for v, e in t if e > shared.get(v, 0)): c / common_n for t, c in whole.items()}
    front = "" if common_n == 1 and not common_t else "−" if common_n == -1 and not common_t else poly_text({common_t: common_n})
    if front and "/" in front and not common_t:
        front = f"({front})"
    say: list[str] = []
    picture = None
    if front and len(whole) > 1:
        say.append(f"Every piece of {start} has {front if front != '−' else '−1'} in it. Take it out: {front}({poly_text(inside)}).")
        picture = _area_model({common_t: common_n}, inside, f)
    factors: list[Poly] = [inside]
    letters = _letters(inside)
    if len(letters) == 1 and len(inside) > 1:
        var = letters[0]
        cs = _coefs(inside, var)
        found, rest = _split(cs)
        if found:
            factors = [_from_coefs(c, var) for c in [*found, rest] if c != [Fraction(1)]]
            factors.sort(key=lambda p: (len(_coefs(p, var)), [-c for c in reversed(_coefs(p, var))]))
            inner = poly_text(inside)
            if len(cs) == 3 and cs[1] == 0:
                r = _from_coefs([Fraction(0), factors[0][((var, 1),)]], var)
                say.append(f"{inner} is one square take away another: {_squared(poly_text(r))} − {x(abs(factors[0][()]))}². That always splits into a sum times a difference.")
            elif len(cs) == 3 and cs[2] == 1:
                m, k = (q[()] for q in factors)
                say.append(f"Look for two numbers that multiply to {x(cs[0])} and add to {x(cs[1])}: {x(m)} and {x(k)}.")
            elif len(cs) == 3:
                say.append(f"Look for two brackets whose first pieces multiply to {poly_text({((var, 2),): cs[2]})} and whose last pieces multiply to {x(cs[0])}, and check the middle adds up to {poly_text({((var, 1),): cs[1]})}.")
            else:
                say.append(f"Try the whole numbers that divide {x(cs[0])}: each {var} that makes {inner} equal 0 gives one bracket.")
            if len(factors) == 2:
                picture = _area_model(factors[0], factors[1], f)
    check = {common_t: common_n}
    for p in factors:
        check = _mul(check, p)
    if check != whole:  # never return a factoring that doesn't multiply back
        raise ExpressionError("I couldn't factor this one safely.")
    alone = len(whole) > 1 and not front and len(factors) == 1
    done = _product(front, factors)
    if alone:
        say.append(f"Nothing divides every piece of {start}, and no brackets with whole numbers multiply to it, so it can't be factored further.")
    elif len(whole) == 1:
        say.append(f"{start} is a single piece already: everything in it is multiplied together.")
    else:
        say += [f"So {start} = {done}.", f"Check by opening the brackets again: it gives {start}."]
    return Outcome(worded(done), say=say, math=[f"{start} = {done}"], kind="factoring",
                   picture={**picture, "total": start, "hide": "sides"} if picture else _lines_picture(text.strip(), say, done))


def _squared(t: str) -> str:
    return f"{t}²" if len(t) == 1 else f"({t})²"


def _product(front: str, factors: list[Poly]) -> str:
    out, seen = front, []
    for p in factors:
        if p in seen:
            continue
        seen.append(p)
        times = factors.count(p)
        body = poly_text(p)
        if len(p) > 1 and (front or len(factors) > 1):
            body = f"({body})"
        elif _const(p) == 1 and front:
            continue
        out += body + (str(times).translate(_UP) if times > 1 else "")
    return out


# ---- squares and quadratics ---------------------------------------------------------------------
def _quadratic(p: Poly) -> tuple[str, Fraction, Fraction, Fraction]:
    letters = _letters(p)
    if len(letters) != 1:
        raise ExpressionError("This needs exactly one letter." if letters else "There's no letter in this.")
    cs = _coefs(p, letters[0])
    if len(cs) != 3:
        raise ExpressionError(f"The highest power here is {len(cs) - 1}; a quadratic has {letters[0]}² as its highest power." +
                              (" Use solve_linear for a straight-line equation." if len(cs) == 2 else ""))
    return letters[0], cs[2], cs[1], cs[0]


def _shifted(var: str, h: Fraction, num) -> str:
    return var if h == 0 else f"{var} {'−' if h > 0 else '+'} {num(abs(h))}"


def _curve(a: Fraction, b: Fraction, c: Fraction, reach: Fraction) -> tuple[list[list[str]], Fraction]:
    h = -b / (2 * a)
    reach = max(reach, Fraction(1))
    pts = [h + reach * Fraction(k, 12) for k in range(-12, 13)]
    return [[x_text(p), x_text(a * p * p + b * p + c)] for p in pts], h


def x_text(v: Fraction) -> str:
    """A coordinate for drawing: rounded, never printed as an answer."""
    return approx_text(v, 6)


@_guarded
def complete_square(expr: str = "", **_: object) -> Outcome:
    text = _right_side(expr)
    num = _num_for(text)
    p = _poly(parse(text, True))
    var, a, b, c = _quadratic(p)
    h = -b / (2 * a)
    k = c - a * h * h
    lead = "" if a == 1 else "−" if a == -1 else f"({num(a)})" if "/" in num(a) else num(a)
    tail = "" if k == 0 else f" {'−' if k < 0 else '+'} {num(abs(k))}"
    square = f"({_shifted(var, h, num)})²" if h else f"{var}²"
    form = f"{lead}{square}{tail}"
    start = poly_text(p, num)
    half = b / a / 2
    say = []
    if h:
        if a != 1:
            say.append(f"Take {num(a)} out of the first two pieces: {lead}({poly_text({((var, 2),): Fraction(1), ((var, 1),): b / a}, num)}){'' if c == 0 else f' {chr(8722) if c < 0 else chr(43)} {num(abs(c))}'}.")
        say.append(f"Half of {num(b / a)} is {num(half)}. A square with sides {_shifted(var, h, num)} covers {poly_text({((var, 2),): Fraction(1), ((var, 1),): b / a, (): half * half}, num)}, which is {num(half * half)} more than we had.")
        say.append(f"Give that back: {num(c)} − {_wrap(num(a * half * half))} = {num(k)}. So {start} = {form}.")
    else:
        say.append(f"There is no plain {var} piece, so {start} is already a square with something added.")
    say.append(f"A square is never below 0, so the {'lowest' if a > 0 else 'highest'} value is {num(k)}, when {var} = {num(h)}.")
    pts, _h = _curve(a, b, c, Fraction(3))
    return Outcome(worded(form), say=say, math=[f"{start} = {form}"], kind="completing the square",
                   picture={"type": "graph", "curves": [{"points": pts}], "points": [{"x": x_text(h), "y": x_text(k), "label": f"({num(h)}, {num(k)})", "answer": True}]})


def _wrap(t: str) -> str:
    return f"({t})" if t.startswith("−") else t


_PICKS = {"": "", "positive": "positive", "larger": "larger", "largest": "larger", "greater": "larger", "smaller": "smaller", "smallest": "smaller", "negative": "negative"}


@_guarded
def solve_quadratic(equation: str = "", pick: str = "", **_: object) -> Outcome:
    from .outcome import choose
    want = choose(pick, _PICKS, "choice of answer") if pick else ""
    if equation.count("=") != 1:
        raise ExpressionError("An equation needs one = sign, like x² = 64 or x² − 5x + 6 = 0.")
    lt, rt = (parse(side, True) for side in equation.split("="))
    num = _num_for(equation)
    p = _add(_poly(lt), _poly(rt), -1)
    var, a, b, c = _quadratic(p)
    given = f"{_close(show(lt))} = {_close(show(rt))}"
    tidy = f"{poly_text(p, num)} = 0"
    say: list[str] = []
    if tidy.replace(" ", "") != given.replace(" ", ""):
        if b:
            say.append(f"Bring everything to one side: {tidy}.")
    inside = b * b - 4 * a * c
    math = [tidy]
    if inside < 0:
        say.append(f"{var}² would have to be {num(-c / a)}, and no real number times itself is negative." if not b else
                   f"Completing the square leaves a square equal to {num(inside / (4 * a * a))}, and no real number times itself is negative.")
        say.append("So no real number works: the curve never touches 0.")
        pts, _h = _curve(a, b, c, Fraction(3))
        return Outcome(worded("no real solution"), say=say, math=math, kind="solving a quadratic", picture={"type": "graph", "curves": [{"points": pts}], "points": []})
    side = s_power(plain(inside / (4 * a * a)), Fraction(1, 2))  # half the gap between the two answers
    mid = plain(-b / (2 * a))
    roots: list[Surd] = [s_plus(mid, side), s_plus(mid, side, -1)] if side else [mid]
    exact = [value_of(r) for r in roots]
    texts = [num(v) if v is not None else surd_text(r) for v, r in zip(exact, roots)]
    if not b:
        say.append(f"{var}² = {num(-c / a)}. Two numbers multiply by themselves to make that: {texts[0]} and {texts[-1]}." if side else f"{var}² = 0, and only 0 does that.")
    elif all(v is not None for v in exact):
        found = factor(expr=poly_text(p, x if num is x else f)) if all(q.denominator == 1 for q in (a, b, c)) else None
        if found:
            say.append(f"Factor: {found.result.text()} = 0.")
        else:
            say.append(f"Halfway between the answers is {num(-b / (2 * a))}, and each is {num(value_of(side) or Fraction(0))} away from it.")
        say.append(f"A product is 0 only when one of its pieces is 0, so {' or '.join(f'{var} = {t}' for t in texts)}." if found else f"So {' or '.join(f'{var} = {t}' for t in texts)}.")
    else:
        say.append(f"It doesn't factor with whole numbers, so complete the square: the answers sit {surd_text(side)} either side of {num(-b / (2 * a))}.")
        say.append(f"So {' or '.join(f'{var} = {t}' for t in texts)}.")
    for v, r, t in zip(exact, roots, texts):
        if v is None:
            say.append(f"{t} is about {approx_text(approx(r)).replace('-', '−')}.")
        else:
            left = _at(_poly(lt), var, v)
            say.append(f"Check {t}: the left side is {num(left)} and the right side is {num(_at(_poly(rt), var, v))}.")
    words = " or ".join(f"{var} = {t}" for t in texts)
    math.append(words)
    result: Quantity = worded(words)
    if want:
        order = sorted(range(len(roots)), key=lambda i: approx(roots[i], 12))
        i = {"larger": order[-1], "smaller": order[0]}.get(want)
        if i is None:
            fits = [j for j in order if (approx(roots[j], 12) > 0) == (want == "positive") and roots[j]]
            if len(fits) != 1:
                raise ExpressionError(f"There isn't exactly one {want} answer: {words}.")
            i = fits[0]
        result = Quantity(exact[i], NONE) if exact[i] is not None else worded(texts[i])  # type: ignore[arg-type]
        say.append(f"The {want} one is {texts[i]}.")
    pts, _h = _curve(a, b, c, approx(side, 6) * Fraction(3, 2))
    return Outcome(result, say=say, math=math, kind="solving a quadratic",
                   picture={"type": "graph", "curves": [{"points": pts}], "points": [{"x": x_text(approx(r, 6)), "y": "0", "label": t, "answer": True} for r, t in zip(roots, texts)]})


def _at(p: Poly, var: str, v: Fraction) -> Fraction:
    return sum((c * v ** dict(t).get(var, 0) for t, c in p.items()), Fraction(0))


# ---- inequalities ------------------------------------------------------------------------------
_FLIP = {"<": ">", ">": "<", "≤": "≥", "≥": "≤"}


@_guarded
def solve_inequality(equation: str = "", **_: object) -> Outcome:
    text = equation.replace("<=", "≤").replace(">=", "≥").replace("=<", "≤").replace("=>", "≥")
    signs = re.findall("[<>≤≥]", text)
    if len(signs) != 1 or "=" in text:
        raise ExpressionError("An inequality needs one sign like <, >, ≤ or ≥, as in 4x + 6 ≥ 9.")
    sign = signs[0]
    lt, rt = (parse(side, True) for side in text.split(sign))
    num = _num_for(text)
    L, R = _poly(lt), _poly(rt)
    turned = _const(L) is not None and _const(R) is None
    letters = _letters(_add(L, _mul({(): Fraction(1)}, R))) or _letters(L) or _letters(R)
    if len(letters) != 1:
        raise ExpressionError(f"I solve for one letter; this has {', '.join(letters)}." if letters else "There's no letter to solve for.")
    var = letters[0]
    gap = _add(L, R, -1)
    if any(_degree(t) > 1 for t in gap):
        raise ExpressionError(f"I solve straight-line inequalities; this one has a power of {var}.")
    a, b = gap.get(((var, 1),), Fraction(0)), gap.get((), Fraction(0))
    if a == 0:
        true = {"<": b < 0, ">": b > 0, "≤": b <= 0, "≥": b >= 0}[sign]
        raise ExpressionError(f"Every number works for {var} here." if true else f"No number works for {var} here.")
    say = []
    if turned:  # 3 > x reads better, and solves more simply, as x < 3
        lt, rt, L, R, a, b, sign = rt, lt, R, L, -a, -b, _FLIP[sign]
    tidy = f"{poly_text(L, num)} {sign} {poly_text(R, num)}"
    if turned:
        say.append(f"Read it from the other side: {tidy}.")
    if any(_has_sum(n) and n.op not in "+-" for n in (lt, rt)):
        say.append(f"Tidy each side: {tidy}.")
    moved = f"{poly_text({((var, 1),): a}, num)} {sign} {num(-b)}"
    if moved != tidy:
        say.append(f"Do the same to both sides until the {var}'s are on one side and plain numbers on the other: {moved}.")
    end = -b / a
    out = sign if a > 0 else _FLIP[sign]
    answer = f"{var} {out} {num(end)}"
    if a != 1:
        doing = f"Divide both sides by {num(a)}. " if a.denominator == 1 or num is x else f"Multiply both sides by {f(1 / a)}. "
        say.append(doing + (f"Doing that with a negative turns the order around (2 < 3, but −2 > −3), so the sign flips: {answer}." if a < 0 else f"That gives {answer}."))
    closed = out in "≤≥"
    if out in ">≥":
        first = end if end.denominator == 1 and closed else Fraction(end // 1 + 1)
        say.append(f"The smallest whole number (integer) that works is {x(first)}, and every one above it works too.")
    else:
        first = end if end.denominator == 1 and closed else Fraction(-((-end) // 1) - 1)
        say.append(f"The greatest whole number (integer) that works is {x(first)}, and every one below it works too.")
    say.append(f"{num(end)} itself {'counts, so its dot is filled in' if closed else 'does not count, so its dot is open'}.")
    return Outcome(worded(answer), say=say, math=list(dict.fromkeys([tidy, moved, answer])), kind="solving an inequality",
                   picture={"type": "number_line", "marks": [{"value": x_text(end), "label": num(end), "answer": True}, {"value": x_text(first), "label": x(first), "answer": True}, {"value": "0", "label": "0"}],
                            "ray": {"from": x_text(end), "up": out in ">≥", "closed": closed}})


# ---- two equations --------------------------------------------------------------------------------
@_guarded
def solve_system(equation: str = "", pick: str = "", **_: object) -> Outcome:
    parts = [p for p in re.split(r"\s*(?:;|,|\n|\band\b)\s*", equation.strip()) if p]
    if len(parts) != 2 or any(p.count("=") != 1 for p in parts):
        raise ExpressionError("Write two equations with ; between them, like 2x + 3y = 5; x − y = 1.")
    num = _num_for(equation)
    polys = []
    for p in parts:
        l, r = p.split("=")
        q = _add(_poly(parse(l, True)), _poly(parse(r, True)), -1)
        if any(_degree(t) > 1 for t in q):
            raise ExpressionError("Both equations must be straight lines, with no powers or letters multiplied together.")
        polys.append(q)
    letters = sorted(set(_letters(polys[0])) | set(_letters(polys[1])))
    if len(letters) != 2:
        raise ExpressionError(f"Two equations are for two letters; this has {len(letters)}.")
    u, w = letters
    if pick and pick not in letters:
        raise ExpressionError(f"\"{pick}\" isn't one of the letters {u} and {w}.")
    (a, b, c), (d, e, g) = ((q.get(((u, 1),), Fraction(0)), q.get(((w, 1),), Fraction(0)), -q.get((), Fraction(0))) for q in polys)

    if (a == b == 0) or (d == e == 0):
        raise ExpressionError("In one of these the letters cancel out, so it isn't a line. Check how it's written.")

    def eq(m: Fraction, n: Fraction, k: Fraction) -> str:
        return f"{poly_text({t: v for t, v in ((((u, 1),), m), (((w, 1),), n)) if v}, num)} = {num(k)}"

    say = [f"Line both up the same way: {eq(a, b, c)} and {eq(d, e, g)}."]
    det = a * e - b * d
    if det == 0:
        same = a * g == c * d and b * g == c * e
        words = "every point on the line" if same else "no solution"
        say.append("The second equation is the first one multiplied through, so they are the same line and every point on it works." if same else
                   "The two lines go in the same direction but in different places, so they never meet: no pair of numbers works in both.")
        return Outcome(worded(words), say=say, math=[eq(a, b, c), eq(d, e, g)], kind="two equations",
                       picture={"type": "graph", "curves": [{"points": _line_points(*q, Fraction(0))} for q in ((a, b, c), (d, e, g))], "points": []})
    vu, vw = (c * e - b * g) / det, (a * g - c * d) / det
    if b == 0 or e == 0:
        first = (a, c) if b == 0 else (d, g)
        say.append(f"One equation has only {u} in it: {u} = {num(first[1] / first[0])}.")
    else:
        # Make the w pieces cancel, using whole multipliers when the numbers are whole.
        whole = b.denominator == e.denominator == 1
        m = lcm(int(b), int(e)) if whole else 0
        k1, k2 = (Fraction(m) / b, Fraction(m) / e) if whole else (e, b)
        if k1 < 0 and k2 < 0:
            k1, k2 = -k1, -k2
        if k1 < 0:
            k1, k2, verb = -k1, k2, "Add them"
        elif k2 < 0:
            k2, verb = -k2, "Add them"
        else:
            verb = "Take the second from the first"
        sign = 1 if verb == "Add them" else -1
        if (k1, k2) != (1, 1):
            say.append(f"Multiply so the {w} pieces match: the first by {num(k1)} is {eq(a * k1, b * k1, c * k1)}, the second by {num(k2)} is {eq(d * k2, e * k2, g * k2)}.")
        top, rhs = a * k1 + sign * d * k2, c * k1 + sign * g * k2
        say.append(f"{verb} and the {w}'s cancel: {poly_text({((u, 1),): top}, num)} = {num(rhs)}, so {u} = {num(vu)}.")
    say.append(f"Put {u} = {num(vu)} back into either equation: {w} = {num(vw)}.")
    say.append(f"Check: {_side(a, b, vu, vw, num)} = {num(c)} and {_side(d, e, vu, vw, num)} = {num(g)}.")
    words = f"{u} = {num(vu)}, {w} = {num(vw)}"
    result: Quantity = Quantity(vu if pick == u else vw, NONE) if pick else worded(words)
    return Outcome(result, say=say, math=[eq(a, b, c), eq(d, e, g), words], kind="two equations",
                   picture={"type": "graph", "curves": [{"points": _line_points(*q, vu), "label": eq(*q)} for q in ((a, b, c), (d, e, g))],
                            "points": [{"x": x_text(vu), "y": x_text(vw), "label": f"({num(vu)}, {num(vw)})", "answer": True}]})


def _side(m: Fraction, n: Fraction, p: Fraction, q: Fraction, num) -> str:
    bits = [_wrap(num(v)) if k == 1 else f"{_wrap(num(k))} × {_wrap(num(v))}" for k, v in ((m, p), (n, q)) if k]
    return " + ".join(bits)


def _line_points(a: Fraction, b: Fraction, c: Fraction, middle: Fraction) -> list[list[str]]:
    """Two ends of the line ax + by = c, around the x we care about."""
    if b == 0:
        return [[x_text(c / a), "-1000000"], [x_text(c / a), "1000000"]]
    return [[x_text(middle + d), x_text((c - a * (middle + d)) / b)] for d in (Fraction(-6), Fraction(6))]


# ---- put a number in ---------------------------------------------------------------------------------
@_guarded
def evaluate_at(expr: str = "", at: str = "", **_: object) -> Outcome:
    text = _right_side(expr)
    tree = parse(text, True)
    values: dict[str, Fraction] = {}
    for part in (p for p in re.split(r"[;,]", at) if p.strip()):
        m = re.match(r"^\s*([A-Za-z])\s*=\s*(.+)$", part)
        if not m:
            raise ExpressionError("Say what each letter is, like x = 3.")
        values[m.group(1)] = _expr.arithmetic(m.group(2))[0]
    missing = [v for v in dict.fromkeys(_vars(tree)) if v not in values]
    if missing:
        raise ExpressionError(f"What is {missing[0]}? Give it as {missing[0]} = a number.")
    fmt = x if "/" not in at else f

    def put(n: Node | None) -> Node | None:
        if n is None:
            return None
        if n.op == "var":
            v = values[n.text]
            return Node("num", value=v, text=f"({fmt(v)})" if v < 0 or "/" in fmt(v) else fmt(v), frac=False)
        return replace(n, left=put(n.left), right=put(n.right))

    filled = put(tree)
    given = " and ".join(f"{fmt(v)} for {k}" for k, v in values.items() if k in _vars(tree))
    from .surds import needs_roots, outcome as surd_outcome
    if needs_roots(filled):
        out = surd_outcome(filled, text.strip())  # type: ignore[arg-type]
        return Outcome(out.result, say=[f"Put {given}: {show(filled)}.", *out.say], math=out.math, kind="putting a number in", picture=out.picture)  # type: ignore[arg-type]
    value, say, math, as_fractions = _expr.arithmetic(filled)  # type: ignore[arg-type]
    say = [f"Put in {given}: {_close(show(tree))} becomes {show(filled)}." if given else "There's no letter in this, so just work it out.", *say]  # type: ignore[arg-type]
    return Outcome(Quantity(value, NONE), say=say, math=[f"{_close(show(tree))} at {', '.join(f'{k} = {fmt(v)}' for k, v in values.items())}", *math],
                   kind="putting a number in", picture=_lines_picture(show(filled), say[1:], x(value)))  # type: ignore[arg-type]


def _vars(n: Node | None) -> list[str]:
    if n is None:
        return []
    return ([n.text] if n.op == "var" else []) + _vars(n.left) + _vars(n.right)


OPERATIONS = {
    "simplify": (simplify, (), ("expr",)),
    "factor": (factor, (), ("expr",)),
    "complete_square": (complete_square, (), ("expr",)),
    "evaluate_at": (evaluate_at, (), ("expr", "at")),
    "solve_quadratic": (solve_quadratic, (), ("equation", "pick")),
    "solve_inequality": (solve_inequality, (), ("equation",)),
    "solve_system": (solve_system, (), ("equation", "pick")),
}
