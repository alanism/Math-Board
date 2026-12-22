"""Exact arithmetic expressions and one-unknown linear equations, for homework.

Worksheets are full of "3/4 + 2/3", "2 + 3 x 4", "15% of 80" and "3x + 5 = 20". The tutor is
never allowed to do arithmetic itself, so these go through the engine like everything else:
a small parser of our own (never eval), exact fractions, and the working shown one step at a
time in the order a person would do it.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from fractions import Fraction
from math import lcm

from .numbers import exact_text

MAX_TEXT = 160
MAX_DIGITS = 60  # a result longer than this isn't a homework answer
MAX_POWER = 12
MAX_SHOWN_STEPS = 16


class ExpressionError(ValueError):
    """The text isn't an expression or equation we can work out; the message says why."""


# ---- tokens ------------------------------------------------------------------------
_MINUS = "-−–"
_TIMES = "*×·xX"  # x only between numbers: "3 x 4"; a lone x elsewhere is a variable
_DIVIDE = "/÷:"
_TOKEN = re.compile(
    r"\s*(?:"
    r"(?P<mixed>\d+\s+\d+\s*/\s*\d+)(?![\d.]|\s*\^)"  # 1 1/2
    r"|(?P<frac>\d+/\d+)(?![\d.]|\s*\^)"  # 3/4 written as one: a fraction, not a division (but 3/4^2 is 3 ÷ 4^2)
    r"|(?P<num>\d+(?:\.\d+)?|\.\d+)(?P<pct>\s*%)?"
    r"|(?P<of>of\b)"
    r"|(?P<root>[√∛]|(?:sqrt|cbrt)(?=\s*\())"
    r"|(?P<var>[A-Za-z])"
    r"|(?P<op>[+\-−–*×·/÷:^=()\[\]])"
    r")"
)


_WHOLE = re.compile(r"\s*(?:(?P<num>\d+(?:\.\d+)?|\.\d+)(?P<pct>\s*%)?)(?P<mixed>(?!))?(?P<frac>(?!))?")


@dataclass
class Tok:
    kind: str  # num, var, op
    text: str
    value: Fraction | None = None
    frac: bool = False  # written as a fraction or mixed number


_RAISED = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁻", "0123456789-")


def plain_powers(text: str) -> str:
    """x² and 10⁻⁴, as typed on many worksheets, become x^2 and 10^-4."""
    return re.sub("[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+", lambda m: "^" + m.group().translate(_RAISED), text)


def tokens(text: str, allow_var: bool) -> list[Tok]:
    if len(text) > MAX_TEXT:
        raise ExpressionError("That's longer than one worksheet problem.")
    out: list[Tok] = []
    pos = 0
    text = plain_powers(text.strip())
    while pos < len(text):
        # 8^4/3 is 8^4 ÷ 3, and √9/16 is √9 ÷ 16: only brackets put the whole fraction inside.
        tight = bool(out) and (out[-1].text == "^" or out[-1].kind == "root")
        if tight and re.match(r"\s*\d+\s+\d+\s*/\s*\d+", text[pos:]):
            raise ExpressionError("Put brackets around a mixed number there, like 4^(1 1/2).")
        m = (tight and _WHOLE.match(text, pos)) or _TOKEN.match(text, pos)
        if not m or m.end() == pos:
            bad = text[pos:].strip()[:1]
            raise ExpressionError(f"I can't read \"{bad}\" in that.")
        pos = m.end()
        if m.group("mixed"):
            w, f = re.split(r"\s+", m.group("mixed").strip(), maxsplit=1)
            n, d = (int(s) for s in re.split(r"\s*/\s*", f))
            if d == 0:
                raise ExpressionError("A fraction can't have 0 at the bottom.")
            out.append(Tok("num", re.sub(r"\s+", " ", m.group("mixed").strip()), Fraction(int(w)) + Fraction(n, d), frac=True))
        elif m.group("frac"):
            n, d = (int(v) for v in m.group("frac").split("/"))
            if d == 0:
                raise ExpressionError("A fraction can't have 0 at the bottom.")
            out.append(Tok("num", m.group("frac"), Fraction(n, d), frac=True))
        elif m.group("num"):
            raw = m.group("num")
            if sum(ch.isdigit() for ch in raw) > 30:
                raise ExpressionError("That number has too many digits.")
            v = Fraction(raw)
            if m.group("pct"):
                out.append(Tok("num", raw + "%", v / 100))
            else:
                out.append(Tok("num", raw, v))
        elif m.group("root"):
            out.append(Tok("root", "3" if m.group("root") in ("∛", "cbrt") else "2"))
        elif m.group("of"):
            out.append(Tok("op", "×"))
        elif m.group("var"):
            ch = m.group("var")
            # "3 x 4": an x between two numbers is a times sign
            # (but 5x(x + 2), written close up, is five x's times a bracket)
            close_up = allow_var and text[pos:pos + 1] == "(" and not text[m.start():m.end()].startswith(" ")
            if ch in "xX" and out and (out[-1].kind == "num" or out[-1].text == ")") and _next_is_number(text, pos) and not close_up:
                out.append(Tok("op", "×"))
            elif not allow_var:
                raise ExpressionError(f"\"{ch}\" is a letter; this is for plain numbers. Use an equation to solve for it.")
            else:
                out.append(Tok("var", ch))
        else:
            op = m.group("op")
            op = "-" if op in _MINUS else "×" if op in _TIMES else "÷" if op in _DIVIDE else "(" if op == "[" else ")" if op == "]" else op
            out.append(Tok("op", op))
    if not out:
        raise ExpressionError("There's nothing to work out.")
    return out


def _next_is_number(text: str, pos: int) -> bool:
    return bool(re.match(r"\s*[\d.(]", text[pos:]))


# ---- parsing: + - then × ÷ then signs, powers and brackets ------------------------------
@dataclass
class Node:
    op: str  # num, var, neg, + - × ÷ ^, root (text "2" or "3" says which)
    value: Fraction | None = None
    text: str = ""
    frac: bool = False
    left: "Node | None" = None
    right: "Node | None" = None


class Parser:
    def __init__(self, toks: list[Tok]):
        self.t = toks
        self.i = 0

    def peek(self) -> Tok | None:
        return self.t[self.i] if self.i < len(self.t) else None

    def take(self, text: str | None = None) -> Tok:
        tok = self.peek()
        if tok is None or (text is not None and tok.text != text):
            raise ExpressionError(f"Expected \"{text}\"." if text else "The expression ends too soon.")
        self.i += 1
        return tok

    def done(self) -> bool:
        return self.i >= len(self.t)

    def expr(self) -> Node:
        node = self.term()
        while (tok := self.peek()) and tok.kind == "op" and tok.text in "+-":
            self.i += 1
            node = Node(tok.text, left=node, right=self.term())
        return node

    def term(self) -> Node:
        node = self.unary()
        while True:
            tok = self.peek()
            if tok and tok.kind == "op" and tok.text in "×÷":
                self.i += 1
                node = Node(tok.text, left=node, right=self.unary())
            elif tok and (tok.kind in ("var", "num", "root") or tok.text == "("):
                node = Node("×", left=node, right=self.unary())  # 3x, 2(x - 1), (a)(b)
            else:
                return node

    def power(self) -> Node:
        base = self.atom()
        tok = self.peek()
        if tok and tok.text == "^":
            self.i += 1
            return Node("^", left=base, right=self.unary())
        return base

    def unary(self) -> Node:
        tok = self.peek()
        if tok and tok.kind == "op" and tok.text in "+-":
            self.i += 1
            inner = self.unary()
            return inner if tok.text == "+" else Node("neg", left=inner)
        return self.power()

    def atom(self) -> Node:
        tok = self.take()
        if tok.kind == "num":
            return Node("num", value=tok.value, text=tok.text, frac=tok.frac)
        if tok.kind == "var":
            return Node("var", text=tok.text)
        if tok.kind == "root":
            nxt = self.peek()
            return Node("root", text=tok.text, left=self.unary() if nxt and nxt.text == "-" else self.atom())
        if tok.text == "(":
            node = self.expr()
            self.take(")")
            return node
        raise ExpressionError(f"\"{tok.text}\" can't go there.")


def parse(text: str, allow_var: bool = False) -> Node:
    p = Parser(tokens(text, allow_var))
    node = p.expr()
    if not p.done():
        raise ExpressionError(f"\"{p.peek().text}\" can't go there.")  # type: ignore[union-attr]
    return node


def _check(v: Fraction) -> Fraction:
    if len(str(abs(v.numerator))) + len(str(v.denominator)) > MAX_DIGITS:
        raise ExpressionError("This gets too big to show.")
    return v


def _power(base: Fraction, exp: Fraction) -> Fraction:
    if exp.denominator != 1 or abs(exp) > MAX_POWER:
        raise ExpressionError(f"Powers must be whole numbers up to {MAX_POWER}.")
    if base == 0 and exp < 0:
        raise ExpressionError("You can't divide by 0.")
    return _check(base ** int(exp))


_VERB = {"+": "add", "-": "subtract", "×": "multiply", "÷": "divide", "^": "work out the power", "neg": "change the sign"}
_SIGN = {"+": "+", "-": "−", "×": "×", "÷": "÷", "^": "^"}


def x(v: Fraction) -> str:
    """Exact, as a person writes it: 3/4, -5, 2.5."""
    return exact_text(v).replace("-", "−")


def f(v: Fraction) -> str:
    """As a fraction: 17/12, −3, never a decimal."""
    s = str(v.numerator) if v.denominator == 1 else f"{abs(v.numerator)}/{v.denominator}"
    return ("−" + s.lstrip("-")) if v < 0 else s


def mixed(v: Fraction) -> str:
    """17/12 as 1 5/12."""
    w, r = divmod(abs(v.numerator), v.denominator)
    return ("−" if v < 0 else "") + (f"{w} {r}/{v.denominator}" if w else f"{r}/{v.denominator}")


def _has_frac(n: Node | None) -> bool:
    return n is not None and (n.frac or _has_frac(n.left) or _has_frac(n.right))


def show(node: Node) -> str:
    """The expression back as text, with brackets only where they matter."""
    if node.op == "num":
        return node.text
    if node.op == "var":
        return node.text
    if node.op == "neg":
        inner = show(node.left)  # type: ignore[arg-type]
        return f"−{inner}" if node.left.op in ("num", "var", "^") else f"−({inner})"  # type: ignore[union-attr]
    if node.op == "root":
        inner = show(node.left)  # type: ignore[arg-type]
        return ("√" if node.text == "2" else "∛") + (inner if node.left.op in ("num", "var") and not node.left.frac else f"({inner})")  # type: ignore[union-attr]
    rank = {"+": 1, "-": 1, "×": 2, "÷": 2, "^": 3}
    l, r = show(node.left), show(node.right)  # type: ignore[arg-type]
    if node.op == "^" and (node.left.op in ("neg", "^") or node.left.frac):
        l = f"({l})"
    elif node.left.op in rank and rank[node.left.op] < rank[node.op]:  # type: ignore[union-attr]
        l = f"({l})"
    if node.op == "^" and (node.right.frac or node.right.op == "neg" and _has_frac(node.right)):  # type: ignore[union-attr]
        r = f"({r})"
    elif node.right.op in rank and (rank[node.right.op] < rank[node.op] or (rank[node.right.op] == rank[node.op] and node.op in "-÷")):  # type: ignore[union-attr]
        r = f"({r})"
    return f"{l} {_SIGN[node.op]} {r}"


# ---- arithmetic ------------------------------------------------------------------------
def _fraction_line(op: str, a: Fraction, b: Fraction, v: Fraction) -> str:
    """The working for one step with fractions, the way it's taught."""
    if op in "+-" and (a.denominator != 1 or b.denominator != 1):
        d = lcm(a.denominator, b.denominator)
        A, B = a * d, b * d
        mid = f"{f(Fraction(int(A), d)) if a.denominator != d else f(a)} {_SIGN[op]} {f(Fraction(int(B), d)) if b.denominator != d else f(b)}"
        raw = f"{int(A + B) if op == '+' else int(A - B)}/{d}"
        if a.denominator != d or b.denominator != d:
            mid = f"{int(A)}/{d} {_SIGN[op]} {int(B)}/{d}"
            return f"{f(a)} {_SIGN[op]} {f(b)}: the same bottom is {d}, so {mid} = {raw}" + (f" = {f(v)}" if raw != f(v) else "")
        return f"{f(a)} {_SIGN[op]} {f(b)} = {raw}" + (f" = {f(v)}" if raw != f(v) else "")
    if op == "×" and (a.denominator != 1 or b.denominator != 1):
        top, bottom = a.numerator * b.numerator, a.denominator * b.denominator
        raw = f"{top}/{bottom}"
        return f"{f(a)} × {f(b)}: tops times tops, bottoms times bottoms, {raw}" + (f" = {f(v)}" if raw != f(v) else "")
    if op == "÷" and (a.denominator != 1 or b.denominator != 1):
        return f"{f(a)} ÷ {f(b)}: flip the second and multiply, {f(a)} × {f(1 / b)} = {f(v)}"
    return f"{f(a)} {_SIGN[op]} {f(b)} = {f(v)}"


def _mixed_literals(n: Node | None) -> list[Node]:
    if n is None:
        return []
    own = [n] if n.op == "num" and n.frac and " " in n.text else []
    return own + _mixed_literals(n.left) + _mixed_literals(n.right)


def arithmetic(text: str | Node) -> tuple[Fraction, list[str], list[str], bool]:
    """Value of an expression, with the working: what to do first, then next."""
    tree = parse(text) if isinstance(text, str) else text
    as_fractions = _has_frac(tree)
    lines: list[tuple[str, str]] = []

    def ev(n: Node) -> Fraction:
        if n.op == "num":
            return n.value  # type: ignore[return-value]
        if n.op == "neg":
            inner = ev(n.left)  # type: ignore[arg-type]
            if n.left.op != "num":
                fmt = f if as_fractions else x
                lines.append(("neg", f"−({fmt(inner)}) = {fmt(-inner)}"))
            return -inner
        a, b = ev(n.left), ev(n.right)  # type: ignore[arg-type]
        if n.op == "+":
            v = a + b
        elif n.op == "-":
            v = a - b
        elif n.op == "×":
            v = a * b
        elif n.op == "÷":
            if b == 0:
                raise ExpressionError("You can't divide by 0.")
            v = a / b
        else:
            v = _power(a, b)
        v = _check(v)
        if n.op == "^":
            fmt = f if as_fractions else x
            base = fmt(a)
            if a < 0 or "/" in base:
                base = f"({base})"
            line = f"{base} ^ {fmt(b)} = {fmt(v)}"
        elif as_fractions:
            line = _fraction_line(n.op, a, b, v)
        else:
            line = f"{x(a)} {_SIGN[n.op]} {x(b)} = {x(v)}"
        lines.append((n.op, line))
        return v

    value = ev(tree)
    say: list[str] = [f"{m.text} is {f(m.value)} as a top-heavy fraction." for m in _mixed_literals(tree)]  # type: ignore[arg-type]
    for i, (op, line) in enumerate(lines[:MAX_SHOWN_STEPS]):
        verb = _VERB[op]
        say.append(f"{'First' if i == 0 else 'Then'} {verb}: {line}." if len(lines) > 1 else f"{verb.capitalize()}: {line}.")
    if len(lines) > MAX_SHOWN_STEPS:
        say.append(f"… {len(lines) - MAX_SHOWN_STEPS} more steps the same way.")
    if len(lines) > 1 and any(op in "×÷^" for op, _ in lines) and any(op in "+-" for op, _ in lines):
        say.insert(0, "Brackets first, then powers, then multiply and divide, then add and subtract.")
    if as_fractions and value.denominator != 1 and abs(value) > 1:
        say.append(f"As a mixed number, {f(value)} is {mixed(value)}.")
    if not lines:
        say.append(f"That's just {f(value) if as_fractions else x(value)}.")
    math = [f"{show(tree)} = {f(value) if as_fractions else x(value)}"]
    return value, say, math, as_fractions


# ---- linear equations -------------------------------------------------------------------
@dataclass
class Lin:
    a: Fraction  # how many of the unknown
    b: Fraction  # plain number


def _lin(n: Node, var: str) -> Lin:
    if n.op == "root":
        raise ExpressionError("A root makes this more than a straight-line equation.")
    if n.op == "num":
        return Lin(Fraction(0), n.value)  # type: ignore[arg-type]
    if n.op == "var":
        if n.text != var:
            raise ExpressionError(f"This has two different letters ({var} and {n.text}); I solve for one.")
        return Lin(Fraction(1), Fraction(0))
    if n.op == "neg":
        p = _lin(n.left, var)  # type: ignore[arg-type]
        return Lin(-p.a, -p.b)
    p, q = _lin(n.left, var), _lin(n.right, var)  # type: ignore[arg-type]
    if n.op == "+":
        return Lin(p.a + q.a, p.b + q.b)
    if n.op == "-":
        return Lin(p.a - q.a, p.b - q.b)
    if n.op == "×":
        if p.a and q.a:
            raise ExpressionError(f"{var} times {var} makes this more than a straight-line equation.")
        return Lin(_check(p.a * q.b + q.a * p.b), _check(p.b * q.b))
    if n.op == "÷":
        if q.a:
            raise ExpressionError(f"Dividing by {var} makes this more than a straight-line equation.")
        if q.b == 0:
            raise ExpressionError("You can't divide by 0.")
        return Lin(p.a / q.b, p.b / q.b)
    if p.a:
        raise ExpressionError(f"A power of {var} makes this more than a straight-line equation.")
    if q.a:
        raise ExpressionError(f"{var} as a power isn't a straight-line equation.")
    return Lin(Fraction(0), _power(p.b, q.b))


def lin_text(e: Lin, var: str, num=None) -> str:
    num = num or f
    parts = []
    if e.a:
        a = e.a
        if a.denominator != 1 and num is f:
            sign = "−" if a < 0 else ""
            term = f"{sign}{var}/{a.denominator}" if abs(a.numerator) == 1 else f"{sign}({abs(a.numerator)}/{a.denominator}){var}"
        else:
            term = var if a == 1 else f"−{var}" if a == -1 else f"{num(a)}{var}"
        parts.append(term)
    if e.b or not parts:
        if parts:
            parts.append(f"{'−' if e.b < 0 else '+'} {num(abs(e.b))}")
        else:
            parts.append(num(e.b))
    return " ".join(parts)


def _same_text(a: str, b: str) -> bool:
    norm = lambda t: t.replace(" ", "").replace("÷", "/").replace("×", "").replace("*", "").replace("−", "-").replace("(", "").replace(")", "")
    return norm(a) == norm(b)


def solve_linear(text: str) -> tuple[str, Fraction, list[str], list[str], dict, bool]:
    if text.count("=") != 1:
        raise ExpressionError("An equation needs one = sign, like 3x + 5 = 20.")
    left_text, right_text = text.split("=")
    letters = sorted({t.text for t in tokens(text.replace("=", " + "), True) if t.kind == "var"})
    if not letters:
        raise ExpressionError("There's no letter to solve for.")
    if len(letters) > 1:
        raise ExpressionError(f"This has more than one letter ({', '.join(letters)}); I solve for one.")
    var = letters[0]
    num = x if "." in text else f  # decimals stay decimals; otherwise fractions, as taught
    lt, rt = parse(left_text, True), parse(right_text, True)
    L, R = _lin(lt, var), _lin(rt, var)
    a, rhs = L.a - R.a, R.b - L.b
    if a == 0:
        raise ExpressionError(f"Every number works for {var} here." if rhs == 0 else f"No number works for {var}: the two sides can never be equal.")
    value = _check(rhs / a)
    say = []
    tidy = f"{lin_text(L, var, num)} = {lin_text(R, var, num)}"
    original = f"{show(lt)} = {show(rt)}"
    if not _same_text(tidy, original):
        say.append(f"Tidy each side: {tidy}.")
    moved = f"{lin_text(Lin(a, Fraction(0)), var, num)} = {num(rhs)}"
    if not _same_text(moved, tidy):
        say.append(f"Keep the scales balanced: do the same to both sides until the {var}'s are on one side and plain numbers on the other: {moved}.")
    if a != 1:
        say.append(f"Divide both sides by {num(a)}: {var} = {num(value)}." if a.denominator == 1 or num is x else f"Multiply both sides by {f(1 / a)}: {var} = {num(value)}.")
    lv, rv = L.a * value + L.b, R.a * value + R.b
    say.append(f"Check: with {var} = {num(value)}, the left side is {num(lv)} and the right side is {num(rv)}. They balance.")
    math = [tidy, moved, f"{var} = {num(rhs)} ÷ {num(a)} = {num(value)}" if a != 1 else f"{var} = {num(value)}"]
    picture = {"type": "balance", "var": var, "left": show(lt), "right": show(rt), "value": num(value), "check": num(lv)}
    return var, value, say, math, picture, num is f
