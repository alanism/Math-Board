"""Plans written by hand or by a coding tool, for the `ucc-math` command and the MCP server.

A plan is what the engine's request says, in a more forgiving form:
{
  "knowns": [{"id": "flour", "label": "flour for 4", "value": "300", "unit": "g"}, ...],
  "steps": [{"id": "s1", "op": "scale", "label": "Flour for 6",
             "inputs": {"amount": "flour", "from_count": "4", "to_count": "6"}, "params": {}}]
}
An input names a known or an earlier step, with or without "#", or is a number written in place.
Knowns may also be given as an object, id to {value, unit, label}.

A board is a plan with a title, an issue and a want. It becomes a Math Board export file, or a
link that Math Board opens. The link carries the problem after the "#", the part of an address a
browser never sends, so it stays on this computer.
"""

from __future__ import annotations

import base64
import json
import os
import re
import time
import uuid
import zlib
from importlib import resources

from .engine import evaluate_text
from .operations import OPERATIONS

HOME = "http://localhost:4747/"  # where the Math Board launcher serves the app
BOARD_KNOWNS = 32  # the app's own limits (parseImport in apps/web/src/model/store.ts)
BOARD_STEPS = 12
_ID = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{0,39}$")


class PlanError(ValueError):
    """The plan can't be read; the message says what to change."""


def descriptions() -> dict[str, str]:
    """Each operation's name, and one line on how to call it."""
    return json.loads(resources.files(__package__).joinpath("operations.json").read_text(encoding="utf-8"))


def to_request(plan: object) -> dict:
    """The engine's request for a plan."""
    if not isinstance(plan, dict):
        raise PlanError("A plan is an object with knowns and steps.")
    knowns = _knowns(plan.get("knowns"))
    steps = plan.get("steps")
    if not isinstance(steps, list) or not steps:
        raise PlanError("A plan needs a list of steps.")
    names = set(knowns)
    out = []
    for number, step in enumerate(steps, 1):
        if not isinstance(step, dict):
            raise PlanError(f"Step {number} must be an object.")
        sid = step.get("id") or f"s{number}"
        op = step.get("op")
        if not isinstance(op, str) or op not in OPERATIONS:
            raise PlanError(f"Step {sid}: \"{op}\" isn't an operation. The operations are: {', '.join(OPERATIONS)}.")
        inputs, params = step.get("inputs") or {}, step.get("params") or {}
        if not isinstance(inputs, dict) or not isinstance(params, dict):
            raise PlanError(f"Step {sid}: inputs and params must be objects.")
        settings = OPERATIONS[op][2]
        for name, value in params.items():
            if name not in settings:
                takes = f"It takes: {', '.join(settings)}." if settings else "It takes none."
                raise PlanError(f"Step {sid}: {op} has no \"{name}\" setting. {takes}")
            if not isinstance(value, (str, int)) or isinstance(value, bool):
                raise PlanError(f"Step {sid}: {name} must be text.")
        out.append({
            "id": sid,
            "op": op,
            "label": step.get("label") or op.replace("_", " "),
            "inputs": {role: [_input(x, names, sid) for x in v] if isinstance(v, list) else _input(v, names, sid)
                       for role, v in inputs.items()},
            "params": {name: str(value) for name, value in params.items()},
        })
        names.add(sid)
    return {"v": 1, "knowns": knowns, "steps": out}


def _knowns(raw: object) -> dict[str, dict]:
    if raw is None:
        return {}
    if isinstance(raw, dict):
        raw = [{**k, "id": key} if isinstance(k, dict) else {"id": key, "value": k} for key, k in raw.items()]
    if not isinstance(raw, list):
        raise PlanError("knowns must be a list.")
    out: dict[str, dict] = {}
    for k in raw:
        kid = k.get("id") if isinstance(k, dict) else None
        if not isinstance(kid, str) or not _ID.match(kid):
            raise PlanError("Each known needs an id: a letter, then letters, digits, - or _.")
        if kid in out:
            raise PlanError(f"Two knowns are called \"{kid}\".")
        out[kid] = {"value": _number(k.get("value"), kid), "unit": k.get("unit") or "", "label": k.get("label") or kid}
    return out


def _number(value: object, name: str) -> str:
    """The number as text, so that it stays exact. Nothing given yet is a blank."""
    if value is None:
        return ""
    if isinstance(value, bool) or not isinstance(value, (str, int, float)):
        raise PlanError(f"{name}: the value must be a number, written as text to keep it exact.")
    return value if isinstance(value, str) else repr(value)


def _input(raw: object, names: set[str], sid: str) -> object:
    if isinstance(raw, dict):
        return {**raw, "value": _number(raw.get("value"), sid)}
    text = _number(raw, f"Step {sid}")
    name = text.removeprefix("#")
    if name in names:
        return f"#{name}"
    if text.startswith("#") or _ID.match(text):
        raise PlanError(f"Step {sid} uses \"{name}\", which isn't a known or an earlier step.")
    return {"value": text}


def check(plan: object) -> dict:
    """The plan worked out by the engine: its response, unchanged."""
    return evaluate_text(_compact(to_request(plan)))


def explain(out: dict) -> str:
    """An engine response in plain text: the answer first, then how."""
    if not out["ok"] and not out.get("partial"):
        where = f" (step {out['step']})" if out.get("step") else ""
        return f"Not worked out{where}: {out['error']}"
    lines = [f"Answer: {out['answer']['display']}"] if out["ok"] else [out["error"]]
    for step in out["steps"]:
        lines += ["", f"{step['label']}: {step['result']['display']}"]
        lines += [f"  {line}" for line in step["say"]]
        if step.get("check"):
            lines.append(f"  Check it another way: {step['check']}")
        lines += [f"  {line}" for line in step["math"]]
    for step in out.get("waiting", []):
        lines += ["", f"{step['label']}: waiting for {', '.join(step['needs'])}"]
    return "\n".join(lines)


def expression_plan(text: str) -> dict:
    """The plan for an exercise as it is written on the page: '3/4 + 2/3', '3x + 5 = 20', 'x² = 64'."""
    if any(sign in text for sign in "<>≤≥"):
        op, params = "solve_inequality", {"equation": text}
    elif ";" in text:
        op, params = "solve_system", {"equation": text}
    elif "=" in text:
        op, params = "solve_quadratic" if re.search(r"²|\^\s*2|\*\*\s*2", text) else "solve_linear", {"equation": text}
    else:
        op, params = "arithmetic", {"expr": text}
    return {"steps": [{"id": "s1", "op": op, "label": text, "params": params}]}


def board(plan: object) -> tuple[dict, dict]:
    """A Math Board export holding the plan as one problem, and the engine's check of it."""
    request = to_request(plan)
    assert isinstance(plan, dict)
    text = {}
    for name, limit in (("title", 200), ("issue", 4000), ("want", 200)):
        value = plan.get(name) or ""
        if not isinstance(value, str) or len(value) > limit:
            raise PlanError(f"{name} must be text of at most {limit} characters.")
        text[name] = value.strip()
    if not text["title"]:
        raise PlanError("A board needs a title.")
    if len(request["knowns"]) > BOARD_KNOWNS or len(request["steps"]) > BOARD_STEPS:
        raise PlanError(f"A board holds at most {BOARD_KNOWNS} knowns and {BOARD_STEPS} steps.")
    out = evaluate_text(_compact(request))
    if not out["ok"] and not out.get("partial"):
        return {}, out
    knowns = [{"id": kid, "label": k["label"], "value": k["value"], "unit": k["unit"]} for kid, k in request["knowns"].items()]
    now = int(time.time() * 1000)
    problem = {
        "id": f"c{uuid.uuid4().hex[:16]}",
        "title": text["title"],
        "kindId": "connector",
        "issue": text["issue"],
        "want": text["want"],
        "knowns": knowns,
        "steps": [{**s, "inputs": {role: [_board_input(x, s["id"]) for x in v] if isinstance(v, list) else _board_input(v, s["id"])
                                   for role, v in s["inputs"].items()}} for s in request["steps"]],
        "rev": 1,
        "hintsShown": 0,
        "createdAt": now,
        "updatedAt": now,
    }
    exported = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    return {"app": "math-board", "version": 1, "exportedAt": exported, "problems": [problem]}, out


def _board_input(ref: object, sid: str) -> str:
    if isinstance(ref, str):
        return ref[1:]
    raise PlanError(f"Step {sid} has a number written in place. On a board, list it in knowns with a label and "
                    "unit, and use its id, so that it can be seen and changed.")


def home() -> str:
    """Where Math Board is: this computer's launcher, or MATH_BOARD_URL for a copy served elsewhere."""
    return os.environ.get("MATH_BOARD_URL") or HOME


def link(export: dict, base: str | None = None) -> str:
    """An address that opens the export in Math Board. The packing carries its own checksum, so a
    link with a character lost in copying is refused rather than read as other numbers."""
    packed = base64.urlsafe_b64encode(zlib.compress(_compact(export).encode("utf-8"), 9)).decode("ascii")
    return f"{(base or home()).split('#')[0]}#board={packed.rstrip('=')}"


def _compact(data: dict) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))
