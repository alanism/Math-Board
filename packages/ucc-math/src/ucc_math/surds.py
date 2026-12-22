"""Exact roots: √96 is 4√6, √5 × √80 is 20, 8^(4/3) is 16.

A value is a sum of terms, each a plain fraction times primes raised to a power between 0 and 1.
√6 is 2^(1/2) × 3^(1/2). Keeping whole powers out of the root is what "simplest form" means, so
every value here is already in simplest form, and roots multiply exactly. No floats: the
decimal shown beside a root is rounded from whole-number roots.
"""

from __future__ import annotations

from fractions import Fraction
from math import isqrt, lcm

from .expressions import MAX_POWER, ExpressionError, Node, f, show, x
from .numbers import approx_text
from .outcome import Outcome, worded
from .quantity import Quantity
from .units import NONE

Key = tuple[tuple[int, Fraction], ...]  # ((prime, power), ...) with 0 < power < 1
Surd = dict[Key, Fraction]

MAX_INSIDE = 10**12  # the largest number whose factors we look for


def iroot(n: int, k: int) -> int:
    """The whole-number part of the k-th root of n."""
    if k == 2:
        return isqrt(n)
    lo, hi = 0, 1 << (n.bit_length() // k + 1)
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if mid**k <= n:
            lo = mid
        else:
            hi = mid - 1
    return lo


def rounded_root(v: Fraction, k: int, step: Fraction) -> Fraction:
    """The k-th root of v (0 or more) to the nearest step, halves up, decided exactly."""
    halves = (2 / step) ** k * v
    return Fraction((iroot(halves.numerator // halves.denominator, k) + 1) // 2) * step


def prime_factors(n: int) -> dict[int, int]:
    if n > MAX_INSIDE:
        raise ExpressionError("That number is too big to take apart into factors.")
    out: dict[int, int] = {}
    p = 2
    while p * p <= n:
        while n % p == 0:
            out[p] = out.get(p, 0) + 1
            n //= p
        p += 1 if p == 2 else 2
    if n > 1:
        out[n] = out.get(n, 0) + 1
    return out


def plain(v: Fraction) -> Surd:
    return {(): v} if v else {}


def value_of(s: Surd) -> Fraction | None:
    """The ordinary number this is, or None when a root is left in it."""
    if not s:
        return Fraction(0)
    return s[()] if set(s) == {()} else None


def _term(coef: Fraction, powers: dict[int, Fraction]) -> tuple[Key, Fraction]:
    key = []
    for p, e in sorted(powers.items()):
        whole = e.numerator // e.denominator
        coef *= Fraction(p) ** whole
        if e != whole:
            key.append((p, e - whole))
    return tuple(key), coef


def plus(a: Surd, b: Surd, sign: int = 1) -> Surd:
    out = dict(a)
    for k, c in b.items():
        out[k] = out.get(k, Fraction(0)) + sign * c
    return {k: c for k, c in out.items() if c}


def multiply(a: Surd, b: Surd) -> Surd:
    out: Surd = {}
    for ka, ca in a.items():
        for kb, cb in b.items():
            powers = dict(ka)
            for p, e in kb:
                powers[p] = powers.get(p, Fraction(0)) + e
            k, c = _term(ca * cb, powers)
            out = plus(out, {k: c})
    return out


def power(a: Surd, e: Fraction) -> Surd:
    if abs(e) > MAX_POWER or e.denominator > MAX_POWER:
        raise ExpressionError(f"That power is too big to show; powers go up to {MAX_POWER}.")
    if not a:
        if e <= 0:
            raise ExpressionError("You can't divide by 0.")
        return {}
    if len(a) > 1:
        if e.denominator != 1 or e < 0:
            raise ExpressionError("I can't take a root of a sum of roots, or divide by one.")
        out = plain(Fraction(1))
        for _ in range(int(e)):
            out = multiply(out, a)
        return out
    (key, coef), = a.items()
    if coef < 0 and e.denominator % 2 == 0:
        raise ExpressionError("No real number times itself makes a negative, so that root isn't a real number.")
    sign = -1 if coef < 0 and e.numerator % 2 else 1
    powers = {p: Fraction(k) for p, k in prime_factors(abs(coef.numerator)).items()}
    for p, k in prime_factors(coef.denominator).items():
        powers[p] = powers.get(p, Fraction(0)) - k
    for p, k in key:
        powers[p] = powers.get(p, Fraction(0)) + k
    k, c = _term(Fraction(sign), {p: q * e for p, q in powers.items()})
    return {k: c}


def approx(s: Surd, places: int = 3) -> Fraction:
    """Close enough to show: each root to far more places than we print, then added."""
    total = Fraction(0)
    for key, coef in s.items():
        n = lcm(*(e.denominator for _, e in key)) if key else 1
        inside = Fraction(1)
        for p, e in key:
            inside *= p ** int(e * n)
        total += coef * (rounded_root(inside, n, Fraction(1, 10**20)) if key else 1)
    scaled = abs(total) * 10**places
    v = Fraction((2 * scaled.numerator + scaled.denominator) // (2 * scaled.denominator), 10**places)
    return -v if total < 0 else v


def _root_text(key: Key) -> str:
    n = lcm(*(e.denominator for _, e in key))
    inside = 1
    for p, e in key:
        inside *= p ** int(e * n)
    return f"√{inside}" if n == 2 else f"∛{inside}" if n == 3 else f"{inside}^(1/{n})"


def surd_text(s: Surd) -> str:
    """4√6, √3/2, 2 + √10."""
    if not s:
        return "0"
    out = ""
    for key, c in sorted(s.items()):
        size = abs(c)
        if not key:
            body = f(size)
        else:
            top = "" if size.numerator == 1 else str(size.numerator)
            body = top + _root_text(key) + (f"/{size.denominator}" if size.denominator != 1 else "")
        out += (("−" if c < 0 else "") if not out else " − " if c < 0 else " + ") + body
    return out


def needs_roots(n: Node | None) -> bool:
    if n is None:
        return False
    if n.op == "root" or (n.op == "^" and _has_part(n.right)):
        return True
    return needs_roots(n.left) or needs_roots(n.right)


def _has_part(n: Node | None) -> bool:
    return n is not None and ((n.op == "num" and n.value.denominator != 1) or n.op == "÷" or _has_part(n.left) or _has_part(n.right))  # type: ignore[union-attr]


def root_line(inside: Fraction, degree: int, result: Surd) -> str:
    """Why a root comes out as it does, from the squares or cubes hiding in it."""
    sign = "√" if degree == 2 else "∛"
    kind = "square" if degree == 2 else "cube"
    v = value_of(result)
    if v is not None:
        r = x(v) if v >= 0 else f"({x(v)})"
        return f"{' × '.join([r] * degree)} = {x(inside)}, so {sign}{x(inside)} = {x(v)}."
    (key, coef), = result.items()
    if inside.denominator == 1 and coef == 1:
        return f"No whole {kind} bigger than 1 divides {x(inside)}, so {sign}{x(inside)} is already as simple as it gets."
    if inside.denominator == 1 and coef.denominator == 1 and coef > 0:
        out = coef**degree
        return f"{x(inside)} = {x(out)} × {x(inside / out)}, and {x(out)} is a {kind} ({' × '.join([x(coef)] * degree)}), so {sign}{x(inside)} = {surd_text(result)}."
    return f"{sign}({f(inside)}) = {surd_text(result)}."


def _working(tree: Node) -> tuple[Surd, list[str]]:
    lines: list[str] = []

    def ev(n: Node) -> Surd:
        if n.op == "num":
            return plain(n.value)  # type: ignore[arg-type]
        if n.op == "neg":
            return multiply(plain(Fraction(-1)), ev(n.left))  # type: ignore[arg-type]
        if n.op == "root":
            inner = ev(n.left)  # type: ignore[arg-type]
            degree = int(n.text)
            out = power(inner, Fraction(1, degree))
            v = value_of(inner)
            lines.append(root_line(v, degree, out) if v is not None and v else f"{show(n)} = {surd_text(out)}.")
            return out
        if n.op == "^":
            base, e = ev(n.left), value_of(ev(n.right))  # type: ignore[arg-type]
            if e is None:
                raise ExpressionError("A root can't be the power here.")
            out = power(base, e)
            b = value_of(base)
            if e.denominator in (2, 3) and b is not None and value_of(power(base, Fraction(1, e.denominator))) is not None:
                r = value_of(power(base, Fraction(1, e.denominator)))
                which = "square" if e.denominator == 2 else "cube"
                lines.append(f"The bottom of the power {f(e)} asks for the {which} root of {x(b)}, which is {x(r)}." +  # type: ignore[arg-type]
                             (f" The top says raise that to the power {x(Fraction(e.numerator))}: {surd_text(out)}." if e.numerator != 1 else ""))
            else:
                lines.append(f"{show(n)} = {surd_text(out)}.")
            return out
        a, b = n.left, n.right
        same_base = n.op in "×÷" and a.op == "^" and b.op == "^" and show(a.left) == show(b.left)  # type: ignore[union-attr,arg-type]
        if same_base:
            ea, eb = value_of(_quiet(a.right)), value_of(_quiet(b.right))  # type: ignore[union-attr,arg-type]
            if ea is not None and eb is not None:
                e = ea + eb if n.op == "×" else ea - eb
                base = show(a.left)  # type: ignore[union-attr,arg-type]
                out = power(_quiet(a.left), e)  # type: ignore[union-attr,arg-type]
                verb, sign = ("add", "+") if n.op == "×" else ("subtract", "−")
                lines.append(f"Both are powers of {base}, so {verb} the powers: {f(ea)} {sign} {f(eb)} = {f(e)}. That makes {base}^{f(e) if e.denominator == 1 and e >= 0 else f'({f(e)})'} = {surd_text(out)}.")
                return out
        if n.op == "×" and a.op == b.op == "root" and a.text == b.text:  # type: ignore[union-attr]
            u, v = value_of(_quiet(a.left)), value_of(_quiet(b.left))  # type: ignore[union-attr,arg-type]
            if u is not None and v is not None and u >= 0 and v >= 0:
                degree = int(a.text)  # type: ignore[union-attr]
                sign = "√" if degree == 2 else "∛"
                out = power(plain(u * v), Fraction(1, degree))
                lines.append(f"Roots multiply inside the root: {show(n)} = {sign}({x(u)} × {x(v)}) = {sign}{x(u * v)}.")
                if u * v:
                    lines.append(root_line(u * v, degree, out))
                return out
        p, q = ev(a), ev(b)  # type: ignore[arg-type]
        if n.op in "+-":
            out = plus(p, q, 1 if n.op == "+" else -1)
        elif n.op == "×":
            out = multiply(p, q)
        else:
            if not q:
                raise ExpressionError("You can't divide by 0.")
            out = multiply(p, power(q, Fraction(-1)))
        sign = {"+": "+", "-": "−", "×": "×", "÷": "÷"}[n.op]
        left, right = surd_text(p), surd_text(q)
        if " " in left and n.op in "×÷":
            left = f"({left})"
        if " " in right and n.op != "+" or right.startswith("−"):
            right = f"({right})"
        if f"{left} {sign} {right}" != surd_text(out):
            lines.append(f"{left} {sign} {right} = {surd_text(out)}.")
        return out

    return ev(tree), lines


def _quiet(n: Node) -> Surd:
    return _working(n)[0]


def outcome(tree: Node, expr: str) -> Outcome:
    s, say = _working(tree)
    v = value_of(s)
    text = x(v) if v is not None else surd_text(s)
    if v is not None:
        result = Quantity(v, NONE)
    else:
        near = approx_text(approx(s))
        result = worded(f"{text} (about {near.replace('-', '−')})")
        say.append(f"{text} is irrational: its decimal goes on forever and never settles into a repeat, so the root is the exact answer. It is about {near.replace('-', '−')}.")
    return Outcome(
        result,
        say=say or [f"That's just {text}."],
        math=[f"{show(tree)} = {text}"],
        kind="roots",
        picture={"type": "arithmetic", "expr": expr, "lines": [line for line in say if "=" in line], "value": text},
    )
