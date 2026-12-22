"""The `ucc-math` command: Math Board's engine for a terminal, a script or a coding tool."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import __version__
from .mcp import main as serve_mcp
from .mcp import operations_text, show_board
from .plans import PlanError, board, check, explain, expression_plan

_PLAN = """A plan is JSON:
  {"knowns": [{"id": "flour", "label": "flour for 4", "value": "300", "unit": "g"}],
   "steps": [{"op": "scale", "label": "Flour for 6",
              "inputs": {"amount": "flour", "from_count": "4", "to_count": "6"}}]}
`ucc-math ops` lists the operations with their inputs and settings."""


def _parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="ucc-math", description="Exact math that explains itself, from Math Board.")
    p.add_argument("--version", action="version", version=f"ucc-math {__version__}")
    sub = p.add_subparsers(dest="command", required=True, metavar="command")

    calc = sub.add_parser("calc", help="work out an exercise as written, e.g. '3/4 + 2/3' or '3x + 5 = 20'")
    calc.add_argument("text")
    plan = {"formatter_class": argparse.RawDescriptionHelpFormatter, "epilog": _PLAN}
    run = sub.add_parser("run", help="work out a plan of several steps", **plan)
    make = sub.add_parser("board", help="turn a plan into a Math Board link or file", **plan)
    for s in (run, make):
        s.add_argument("file", nargs="?", default="-", help="the plan, or - to read it from standard input (the default)")
    for s in (calc, run):
        s.add_argument("--json", action="store_true", help="print the engine's whole response")
    make.add_argument("--save", metavar="FILE", help="write a file for Math Board's Import button instead of a link")
    make.add_argument("--open", action="store_true", help="open the board in the browser")
    sub.add_parser("ops", help="list the operations")
    sub.add_parser("mcp", help="serve Math Board to a coding tool over MCP")
    return p


def _read(file: str) -> object:
    try:
        text = sys.stdin.read() if file == "-" else Path(file).read_text(encoding="utf-8-sig")
        return json.loads(text, parse_float=str)
    except OSError as err:
        raise PlanError(f"Can't read {file}: {err.strerror}") from None
    except ValueError as err:
        raise PlanError(f"The plan isn't valid JSON: {err}") from None


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args[:1] == ["mcp"] and len(args) == 1:
        serve_mcp()
        return 0
    for stream in (sys.stdin, sys.stdout, sys.stderr):  # Windows would use an older encoding for a pipe
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    if args[:1] == ["calc"]:  # '-3^2' is an exercise, not an option
        flags = [a for a in args[1:] if a in ("--json", "-h", "--help")]
        args = ["calc", *flags, "--", *[a for a in args[1:] if a not in (*flags, "--")]]
    opts = _parser().parse_args(args)
    try:
        return _run(opts)
    except PlanError as err:
        print(err, file=sys.stderr)
        return 1


def _run(opts: argparse.Namespace) -> int:
    if opts.command == "ops":
        print(operations_text())
        return 0
    if opts.command == "board":
        plan = _read(opts.file)
        if opts.save:
            export, out = board(plan)
            text, ok = explain(out), bool(export)
            if ok:
                try:
                    Path(opts.save).write_text(json.dumps(export, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
                except OSError as err:
                    raise PlanError(f"Can't write {opts.save}: {err.strerror}") from None
                text += f"\n\nSaved {opts.save}. Bring it in with Import in Math Board."
        else:
            text, ok = show_board(plan, opts.open)  # type: ignore[arg-type]
    else:
        out = check(expression_plan(opts.text) if opts.command == "calc" else _read(opts.file))
        text = json.dumps(out, ensure_ascii=False, indent=1) if opts.json else explain(out)
        ok = bool(out["ok"])
    print(text, file=sys.stdout if ok or getattr(opts, "json", False) else sys.stderr)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
