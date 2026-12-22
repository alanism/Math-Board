"""Math Board as an MCP server, for Claude Code, Codex, Hermes and other coding tools.

It talks over standard input and output, one JSON message a line, and needs nothing installed
beside this package. It serves both kinds of client: those that open with `initialize` (revisions
to 2025-11-25) and those that name the protocol version on each request (2026-07-28).
Nothing here uses the network; the one thing it can start is this computer's own browser.
"""

from __future__ import annotations

import json
import os
import socket
import sys
import webbrowser
from typing import Any, TextIO
from urllib.parse import urlsplit

from . import __version__
from .operations import OPERATIONS
from .plans import PlanError, board, check, descriptions, explain, home, link

MODERN = "2026-07-28"
LEGACY = ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")
META = "io.modelcontextprotocol/"
SERVER = {"name": "math-board", "title": "Math Board", "version": __version__}
INSTRUCTIONS = (
    "Math Board works problems out exactly and explains them. Use calculate for any number you give the user "
    "instead of working it out yourself. Use make_board when the user wants to see, change or be taught the "
    "problem. list_operations says how to call each operation."
)

_KNOWNS = {
    "type": "array",
    "description": "The numbers the problem gives.",
    "items": {
        "type": "object",
        "properties": {
            "id": {"type": "string", "description": "short name the steps use, e.g. flour"},
            "label": {"type": "string", "description": "what the number is, in plain words"},
            "value": {"type": "string", "description": "the number as written: 300, 2.5, 3/4, 1 1/2. Leave it blank if it isn't known yet"},
            "unit": {"type": "string", "description": "g, cup, ft, $, %, $ per gallon, people… or blank"},
        },
        "required": ["id", "value"],
    },
}


def _steps(inputs: str) -> dict:
    return {
        "type": "array",
        "minItems": 1,
        "description": "Worked in order; the last one is the answer.",
        "items": {
            "type": "object",
            "properties": {
                "id": {"type": "string", "description": "short name, so that a later step can use this result"},
                "op": {"type": "string", "enum": list(OPERATIONS)},
                "label": {"type": "string", "description": "what this step finds, in plain words"},
                "inputs": {"type": "object", "description": inputs},
                "params": {"type": "object", "description": "text settings, e.g. {\"expr\": \"3/4 + 2/3\"} for arithmetic or {\"to\": \"km\"} for convert"},
            },
            "required": ["op"],
        },
    }


TOOLS = [
    {
        "name": "calculate",
        "title": "Work it out exactly",
        "description": "Work out a problem of one or more steps with exact fractions and units, and get the answer with each "
                       "step explained in words and symbols. For a plain exercise use one arithmetic step with params "
                       "{\"expr\": \"3/4 + 2/3\"}, or solve_linear with {\"equation\": \"3x + 5 = 20\"}. "
                       "list_operations gives the inputs of the others.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "knowns": _KNOWNS,
                "steps": _steps("role to the id of a known or an earlier step, or a number written in place, "
                                "e.g. {\"amount\": \"flour\", \"from_count\": \"4\", \"to_count\": \"6\"}. "
                                "The role parts takes a list"),
            },
            "required": ["steps"],
        },
        "annotations": {"readOnlyHint": True, "openWorldHint": False},
    },
    {
        "name": "list_operations",
        "title": "List the operations",
        "description": "How to call each operation: its inputs, then after ; its settings.",
        "inputSchema": {"type": "object", "additionalProperties": False},
        "annotations": {"readOnlyHint": True, "openWorldHint": False},
    },
    {
        "name": "make_board",
        "title": "Put a problem on Math Board",
        "description": "Put a problem on Math Board, where the user sees it as a picture, changes the numbers and works it "
                       "through. The engine checks it first. Returns a link for the user; set open to show it in their "
                       "browser now. It is always added as a new problem.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "a few words"},
                "issue": {"type": "string", "description": "the problem as the user told it"},
                "want": {"type": "string", "description": "what they want to find"},
                "knowns": _KNOWNS,
                "steps": _steps("role to the id of a known or an earlier step, e.g. {\"amount\": \"flour\", "
                                "\"from_count\": \"serves\", \"to_count\": \"want\"}. The role parts takes a list. "
                                "Every number goes in knowns"),
                "open": {"type": "boolean", "description": "open it in the user's browser now"},
            },
            "required": ["title", "steps"],
        },
        "annotations": {"readOnlyHint": False, "destructiveHint": False, "openWorldHint": False},
    },
]


def operations_text() -> str:
    return "\n".join(descriptions().values())


def is_running(url: str) -> bool:
    """Whether something answers where Math Board should be. Only asked about this computer."""
    at = urlsplit(url)
    if at.hostname not in ("localhost", "127.0.0.1", "::1"):
        return True
    try:
        with socket.create_connection((at.hostname, at.port or (443 if at.scheme == "https" else 80)), timeout=1):
            return True
    except (OSError, ValueError):
        return False


def show_board(plan: dict, want_open: bool) -> tuple[str, bool]:
    """What to tell the caller about a new board, and whether it was made."""
    export, out = board(plan)
    if not export:
        return explain(out), False
    url = link(export)
    lines = [explain(out), "", f"Board: {url}"]
    if not is_running(url):
        lines.append(f"Math Board isn't running at {home()}. Start it, then open the link.")
    elif want_open:
        opened = webbrowser.open(url)
        lines.append("Opened in the browser." if opened else "The browser didn't open; give the user the link.")
    return "\n".join(lines), True


def call(name: str, args: dict) -> dict:
    ok = True
    try:
        if name == "calculate":
            out = check(args)
            text, ok = explain(out), bool(out["ok"] or out.get("partial"))
        elif name == "list_operations":
            text = operations_text()
        else:
            text, ok = show_board(args, args.get("open") is True)
    except PlanError as err:
        text, ok = str(err), False
    return {"content": [{"type": "text", "text": text}], "isError": not ok}


class RpcError(Exception):
    def __init__(self, code: int, message: str, data: object = None):
        super().__init__(message)
        self.body = {"code": code, "message": message, **({"data": data} if data is not None else {})}


def handle(message: object) -> object | None:
    """The reply to one message, or None when none is due."""
    if isinstance(message, list):  # a batch, which revision 2025-03-26 allows
        replies = [r for r in map(handle, message) if r is not None]
        return replies or None
    if not isinstance(message, dict) or not isinstance(message.get("method"), str):
        if isinstance(message, dict) and ("result" in message or "error" in message):
            return None  # a reply; this server never asks anything
        return _reply(None, error={"code": -32600, "message": "Invalid request"})
    if "id" not in message:
        return None
    try:
        return _reply(message["id"], result=_answer(message["method"], message.get("params")))
    except RpcError as err:
        return _reply(message["id"], error=err.body)
    except Exception as err:  # noqa: BLE001  one bad request must not end the session
        print(f"ucc-math mcp: {type(err).__name__}: {err}", file=sys.stderr)
        return _reply(message["id"], error={"code": -32603, "message": "Internal error"})


def _reply(rid: object, **body: object) -> dict:
    return {"jsonrpc": "2.0", "id": rid, **body}


def _answer(method: str, params: object) -> dict:
    params = {} if params is None else params
    if not isinstance(params, dict):
        raise RpcError(-32602, "params must be an object")
    meta = params.get("_meta")
    version = meta.get(f"{META}protocolVersion") if isinstance(meta, dict) else None
    if version is not None and version != MODERN:
        raise RpcError(-32022, "Unsupported protocol version", {"supported": [MODERN, *LEGACY], "requested": version})

    if version is None and method == "initialize":
        asked = params.get("protocolVersion")
        return {"protocolVersion": asked if asked in LEGACY else LEGACY[0], "capabilities": {"tools": {}},
                "serverInfo": SERVER, "instructions": INSTRUCTIONS}
    if version is None and method == "ping":
        return {}

    result: dict[str, Any]
    if method == "server/discover":
        result = {"supportedVersions": [MODERN, *LEGACY], "capabilities": {"tools": {}}, "instructions": INSTRUCTIONS}
    elif method == "tools/list":
        result = {"tools": TOOLS}
    elif method == "tools/call":
        name, args = params.get("name"), params.get("arguments")
        if name not in [t["name"] for t in TOOLS]:
            raise RpcError(-32602, f"Unknown tool: {name}")
        if args is not None and not isinstance(args, dict):
            raise RpcError(-32602, "arguments must be an object")
        result = call(name, args or {})
    else:
        raise RpcError(-32601, f"Method not found: {method}")

    if version is None and method != "server/discover":
        return result
    if method != "tools/call":  # the list changes only with the version of this package
        result |= {"ttlMs": 3_600_000, "cacheScope": "public"}
    return {"resultType": "complete", **result, "_meta": {f"{META}serverInfo": SERVER}}


def serve(source: TextIO, sink: TextIO) -> None:
    for line in source:
        if not line.strip():
            continue
        try:
            message = json.loads(line, parse_float=str)
        except (ValueError, RecursionError):
            reply: object | None = _reply(None, error={"code": -32700, "message": "Parse error"})
        else:
            reply = handle(message)
        if reply is not None:
            sink.write(json.dumps(reply, ensure_ascii=False, separators=(",", ":")) + "\n")
            sink.flush()


def main() -> None:
    # The protocol keeps the real input and output to itself: a browser started from here would
    # otherwise share them, and a stray line from it would break the conversation.
    source = os.fdopen(os.dup(0), "r", encoding="utf-8", errors="replace", newline="\n")
    sink = os.fdopen(os.dup(1), "w", encoding="utf-8", newline="\n")
    nothing = os.open(os.devnull, os.O_RDONLY)
    os.dup2(nothing, 0)
    os.dup2(2, 1)
    try:
        serve(source, sink)
    except (BrokenPipeError, KeyboardInterrupt):
        os._exit(0)  # the client has gone; there is no one to flush to
