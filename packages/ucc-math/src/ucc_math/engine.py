"""Entry point: one JSON request in, one JSON response out.

Request (version 1):
{
  "v": 1,
  "rev": "card-7:12",                      # echoed back; the app applies a result only if it still matches
  "knowns": {"flour": {"value": "300", "unit": "g", "label": "flour"}, ...},
  "steps": [
    {"id": "s1", "op": "scale", "label": "Flour for 6",
     "inputs": {"amount": "#flour", "from_count": "#serves", "to_count": "#want"},
     "params": {}}
  ]
}
Inputs are "#name" references to a known or an earlier step, or an inline {"value", "unit"}.
The last step is the answer. Nothing in a request can run code or add operations.

A known left blank (or one that can't be read as a number yet) holds up only the steps that
need it. Every other step is still worked out, and the response says what is still needed:
{"ok": false, "partial": true, "error": "Still needed: ...", "needs": [...], "steps": [...worked out],
 "waiting": [{"id", "op", "label", "needs": [known ids]}]}. A blank is honest; a zero would be a claim.
"""

from __future__ import annotations

import json
import re

from . import __version__
from .numbers import NumberError
from .operations import OPERATIONS, OperationError, Outcome
from .outcome import TextResult
from .quantity import Quantity, QuantityError
from .units import UnitError

MAX_BYTES = 4096
MAX_STEPS = 32
MAX_KNOWNS = 64
# How long each text setting may be; any other is a word or two.
TEXT_LIMITS = {"expr": 160, "equation": 160, "at": 80, "move": 80, "lines": 480, "rules": 160, "options": 160, "angles": 80, "places": 80, "where": 60}
_ID = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{0,39}$")


class RequestError(ValueError):
    pass


def _fail(reason: str, rev: object = None, step: str | None = None) -> dict:
    out = {"ok": False, "engine": f"ucc-math {__version__}", "error": reason, "rev": rev}
    if step:
        out["step"] = step
    return out


def run(request: str) -> str:
    """JSON text in, JSON text out. Never raises."""
    return json.dumps(evaluate_text(request), ensure_ascii=False)


def evaluate_text(request: str) -> dict:
    if not isinstance(request, str):
        return _fail("The request must be JSON text.")
    if len(request.encode("utf-8")) > MAX_BYTES:
        return _fail(f"The request is larger than {MAX_BYTES} bytes.")
    try:
        data = json.loads(request, parse_float=lambda s: s, parse_constant=_reject_constant)
    except (ValueError, RequestError) as err:
        return _fail(f"The request isn't valid JSON: {err}")
    return evaluate(data)


def _reject_constant(name: str) -> None:
    raise RequestError(f"{name} is not a number")


def evaluate(data: object) -> dict:
    rev = data.get("rev") if isinstance(data, dict) else None
    try:
        return _evaluate(data, rev)
    except (RequestError, NumberError, UnitError, QuantityError) as err:
        return _fail(str(err), rev)


def _evaluate(data: object, rev: object) -> dict:
    if not isinstance(data, dict) or data.get("v") != 1:
        raise RequestError("Unsupported request version; expected v: 1.")
    if rev is not None and not isinstance(rev, (str, int)):
        raise RequestError("rev must be text or a whole number.")
    knowns_raw = data.get("knowns") or {}
    steps_raw = data.get("steps")
    if not isinstance(knowns_raw, dict) or len(knowns_raw) > MAX_KNOWNS:
        raise RequestError("knowns must be an object with at most 64 entries.")
    if not isinstance(steps_raw, list) or not 1 <= len(steps_raw) <= MAX_STEPS:
        raise RequestError("steps must be a list of 1 to 32 steps.")

    values: dict[str, Quantity] = {}
    labels: dict[str, str] = {}
    blocked: dict[str, list[str]] = {}  # known or step id -> the knowns it is waiting for
    needs = []
    knowns_out = []
    for key, raw in knowns_raw.items():
        if not _ID.match(key):
            raise RequestError(f"\"{key}\" isn't a valid name for a known.")
        labels[key] = _label(raw, key)
        try:
            q = Quantity.parse(raw)
        except (NumberError, UnitError, QuantityError) as err:
            # Only the steps that need this number wait for it.
            value = raw.get("value") if isinstance(raw, dict) else None
            empty = value is None or (isinstance(value, str) and not value.strip())
            blocked[key] = [key]
            needs.append({"id": key, "label": labels[key], "problem": None if empty else str(err)})
            continue
        values[key] = q
        knowns_out.append({"id": key, "label": labels[key], **q.as_json()})

    steps_out = []
    waiting = []
    outcome: Outcome | None = None
    for index, step in enumerate(steps_raw):
        if not isinstance(step, dict):
            raise RequestError(f"Step {index + 1} must be an object.")
        sid = step.get("id") or f"s{index + 1}"
        if not isinstance(sid, str) or not _ID.match(sid) or sid in values or sid in blocked:
            raise RequestError(f"Step {index + 1} needs a unique id.")
        op = step.get("op")
        if op not in OPERATIONS:
            return _fail(f"\"{op}\" isn't an operation I know.", rev, sid)
        fn, roles, text_params = OPERATIONS[op]
        inputs = step.get("inputs") or {}
        params = step.get("params") or {}
        if not isinstance(inputs, dict) or not isinstance(params, dict):
            raise RequestError(f"Step {sid}: inputs and params must be objects.")
        missing = [r for r in roles if r not in inputs]
        if missing:
            return _fail(f"Step {sid} is missing: {', '.join(missing)}.", rev, sid)
        unknown = [r for r in inputs if r not in roles]
        if unknown:
            return _fail(f"Step {sid} has inputs it doesn't use: {', '.join(unknown)}.", rev, sid)
        if "parts" in roles and (not isinstance(inputs["parts"], list) or not 1 <= len(inputs["parts"]) <= 32):
            raise RequestError(f"Step {sid}: parts must be a list of 1 to 32 values.")
        label = (step.get("label") if isinstance(step.get("label"), str) else sid)[:80]
        refs = [r[1:] for role in roles for r in (inputs[role] if role == "parts" else [inputs[role]])
                if isinstance(r, str) and r.startswith("#")]
        waits = list(dict.fromkeys(k for r in refs for k in blocked.get(r, [])))
        if waits:
            blocked[sid] = waits
            labels[sid] = label
            waiting.append({"id": sid, "op": op, "label": label, "needs": waits})
            continue
        kwargs: dict[str, object] = {}
        used = []
        try:
            for role in roles:
                ref = inputs[role]
                if role == "parts":
                    resolved = [_resolve(r, values, labels) for r in ref]
                    kwargs[role] = [q for q, _ in resolved]
                    used += [{"role": "part", "ref": src, "label": lab, **q.as_json()}
                             for q, (src, lab) in resolved]
                else:
                    q, (src, lab) = _resolve(ref, values, labels)
                    kwargs[role] = q
                    used.append({"role": role, "ref": src, "label": lab, **q.as_json()})
            for name in text_params:
                if name in params:
                    limit = TEXT_LIMITS.get(name, 24)
                    if not isinstance(params[name], str) or len(params[name]) > limit:
                        raise RequestError(f"Step {sid}: {name} must be short text.")
                    kwargs[name] = params[name]
            outcome = fn(**kwargs)
        except (OperationError, NumberError, UnitError, QuantityError) as err:
            return _fail(str(err), rev, sid)
        except ArithmeticError:  # a corner no operation foresaw: still an answer, never a crash
            return _fail("That can't be worked out with these numbers.", rev, sid)
        values[sid] = outcome.result
        labels[sid] = label
        steps_out.append({
            "id": sid,
            "op": op,
            "label": labels[sid],
            "kind": outcome.kind,
            "inputs": used,
            "result": outcome.result.as_json(),
            "say": outcome.say,
            "math": outcome.math,
            "picture": outcome.picture,
            **({"check": outcome.check} if outcome.check else {}),
        })

    if waiting:
        held = {k for w in waiting for k in w["needs"]}
        needs = [n for n in needs if n["id"] in held]
        return {
            "ok": False,
            "partial": True,
            "engine": f"ucc-math {__version__}",
            "rev": rev,
            "error": _still_needed(needs),
            "needs": needs,
            "knowns": knowns_out,
            "steps": steps_out,
            "waiting": waiting,
        }

    assert outcome is not None
    answer = steps_out[-1]
    return {
        "ok": True,
        "engine": f"ucc-math {__version__}",
        "rev": rev,
        "shape": "one step" if len(steps_out) == 1 else f"{len(steps_out)} steps",
        "kind": answer["kind"] if len(steps_out) == 1 else "multi-step: " + ", then ".join(
            dict.fromkeys(s["kind"] for s in steps_out)),
        "knowns": knowns_out,
        "steps": steps_out,
        "answer": {"step": answer["id"], "label": answer["label"], **answer["result"]},
    }


def _still_needed(needs: list[dict]) -> str:
    blank = [n["label"] for n in needs if n["problem"] is None]
    parts = [f"Still needed: {', '.join(blank)}."] if blank else []
    return " ".join(parts + [f"{n['label']}: {n['problem']}" for n in needs if n["problem"]])


def _label(raw: object, key: str) -> str:
    if isinstance(raw, dict) and isinstance(raw.get("label"), str) and raw["label"].strip():
        return raw["label"].strip()[:80]
    return key


def _resolve(ref: object, values: dict[str, Quantity], labels: dict[str, str]):
    if isinstance(ref, str) and ref.startswith("#"):
        key = ref[1:]
        if key not in values:
            raise RequestError(f"\"{key}\" hasn't been given or worked out yet.")
        if isinstance(values[key], TextResult):
            raise RequestError(f"\"{labels[key]}\" is {values[key].text()}, not one number, so a later step can't use it.")
        return values[key], (key, labels[key])
    if isinstance(ref, dict):
        return Quantity.parse(ref), (None, _label(ref, "value"))
    raise RequestError("Each input must be a #reference or a {value, unit}.")
