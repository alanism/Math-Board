"""The `ucc-math` command and the MCP server, as a coding tool meets them."""

import base64
import json
import subprocess
import sys
import zlib
from pathlib import Path

import pytest

from ucc_math import cli, mcp, plans
from ucc_math.operations import OPERATIONS

FIXTURES = Path(__file__).parent / "fixtures"
PLAN = json.loads((FIXTURES / "board_link.json").read_text(encoding="utf-8"))["plan"]


def unpack(url: str) -> dict:
    packed = url.split("#board=")[1]
    return json.loads(zlib.decompress(base64.urlsafe_b64decode(packed + "=" * (-len(packed) % 4))))


def ask(method: str, params: dict | None = None, rid: int = 1) -> dict:
    return mcp.handle({"jsonrpc": "2.0", "id": rid, "method": method, **({"params": params} if params is not None else {})})


def tool(name: str, args: dict) -> tuple[str, bool]:
    result = ask("tools/call", {"name": name, "arguments": args})["result"]
    return result["content"][0]["text"], result["isError"]


MODERN = {"_meta": {"io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {}}}


# ---- plans ----------------------------------------------------------------------


def test_every_operation_is_described():
    assert list(plans.descriptions()) and set(plans.descriptions()) == set(OPERATIONS)
    for op, text in plans.descriptions().items():
        assert text.startswith(f"{op}(")
        assert all(name in text for name in OPERATIONS[op][1]), op


def test_a_plan_is_worked_out():
    assert plans.check(PLAN)["answer"]["display"] == "5 cans"


def test_numbers_can_be_written_in_place_and_stay_exact():
    step = {"op": "scale", "inputs": {"amount": {"value": "0.1", "unit": "kg"}, "from_count": 3, "to_count": "1/2"}}
    assert plans.check({"steps": [step]})["answer"]["value"] == "1/60"


def test_knowns_may_be_an_object():
    plan = {"knowns": {"a": {"value": 7}, "b": 5}, "steps": [{"op": "add", "inputs": {"parts": ["a", "#b", "1"]}}]}
    assert plans.check(plan)["answer"]["value"] == "13"


def test_a_blank_known_holds_up_only_its_steps():
    out = plans.check({"knowns": [{"id": "a", "label": "width", "value": None}], "steps": [{"op": "times", "inputs": {"count": "a", "each": "2"}}]})
    assert out["partial"]
    assert "Still needed: width" in plans.explain(out)


@pytest.mark.parametrize("plan, says", [
    ("no", "object"),
    ({}, "steps"),
    ({"steps": ["x"]}, "Step 1 must be an object"),
    ({"steps": [{"op": "guess"}]}, "isn't an operation"),
    ({"steps": [{"op": ["add"]}]}, "isn't an operation"),
    ({"steps": [{"op": "arithmetic", "params": {"expression": "1 + 1"}}]}, "It takes: expr"),
    ({"steps": [{"op": "times", "inputs": {"count": "flour", "each": "2"}}]}, "\"flour\", which isn't a known"),
    ({"steps": [{"op": "times", "inputs": {"count": True, "each": "2"}}]}, "must be a number"),
    ({"knowns": [{"id": "1a", "value": "2"}], "steps": [{"op": "add"}]}, "needs an id"),
    ({"knowns": [{"id": "a", "value": "2"}, {"id": "a", "value": "3"}], "steps": [{"op": "add"}]}, "Two knowns"),
])
def test_a_plan_that_cannot_be_read_says_why(plan, says):
    with pytest.raises(plans.PlanError, match=".*"):
        plans.check(plan)
    try:
        plans.check(plan)
    except plans.PlanError as err:
        assert says in str(err)


# ---- boards ---------------------------------------------------------------------


def test_a_board_link_holds_the_problem():
    export, out = plans.board(PLAN)
    assert out["ok"]
    assert unpack(plans.link(export)) == export
    problem = export["problems"][0]
    assert problem["title"] == PLAN["title"]
    assert problem["steps"][1]["inputs"] == {"need": "area", "per_pack": "covers"}
    assert plans.board(PLAN)[0]["problems"][0]["id"] != problem["id"]


def test_the_shared_link_still_reads():
    """The web app's tests open this same link."""
    shared = json.loads((FIXTURES / "board_link.json").read_text(encoding="utf-8"))
    [problem] = unpack(shared["link"])["problems"]
    [fresh] = plans.board(PLAN)[0]["problems"]
    changing = ("id", "createdAt", "updatedAt")
    assert {k: v for k, v in problem.items() if k not in changing} == {k: v for k, v in fresh.items() if k not in changing}


def test_a_board_wants_its_numbers_named():
    with pytest.raises(plans.PlanError, match="list it in knowns"):
        plans.board({"title": "t", "steps": [{"op": "times", "inputs": {"count": "3", "each": "2"}}]})
    with pytest.raises(plans.PlanError, match="title"):
        plans.board({**PLAN, "title": " "})
    with pytest.raises(plans.PlanError, match="at most"):
        plans.board({"title": "t", "steps": [{"op": "arithmetic", "params": {"expr": "1"}}] * 13})


def test_a_board_that_does_not_work_out_is_not_made():
    text, error = tool("make_board", {"title": "t", "steps": [{"op": "arithmetic", "params": {"expr": "1/0"}}]})
    assert error and "#board=" not in text


# ---- the MCP server -------------------------------------------------------------


def test_an_older_client_opens_with_a_handshake():
    hello = ask("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}})["result"]
    assert hello["protocolVersion"] == "2025-06-18"
    assert hello["serverInfo"]["name"] == "math-board"
    assert ask("initialize", {"protocolVersion": "2031-01-01"})["result"]["protocolVersion"] == "2025-11-25"
    assert mcp.handle({"jsonrpc": "2.0", "method": "notifications/initialized"}) is None
    assert ask("ping")["result"] == {}
    assert set(ask("tools/list")["result"]) == {"tools"}


def test_a_newer_client_names_the_version_each_time():
    found = ask("server/discover", MODERN)["result"]
    assert "2026-07-28" in found["supportedVersions"] and found["resultType"] == "complete"
    listed = ask("tools/list", MODERN)["result"]
    assert listed["ttlMs"] > 0 and listed["cacheScope"] == "public"
    done = ask("tools/call", {**MODERN, "name": "calculate", "arguments": PLAN})["result"]
    assert done["resultType"] == "complete" and "ttlMs" not in done
    assert done["_meta"]["io.modelcontextprotocol/serverInfo"]["name"] == "math-board"
    assert ask("initialize", MODERN)["error"]["code"] == -32601
    other = {"_meta": {"io.modelcontextprotocol/protocolVersion": "2031-01-01"}}
    refused = ask("tools/list", other)["error"]
    assert refused["code"] == -32022 and refused["data"]["requested"] == "2031-01-01"


def test_the_tools_answer():
    text, error = tool("calculate", PLAN)
    assert not error and text.startswith("Answer: 5 cans")
    assert tool("list_operations", {})[0].count("\n") == len(OPERATIONS) - 1
    text, error = tool("calculate", {"steps": [{"op": "guess"}]})
    assert error and "isn't an operation" in text


def test_a_board_opens_only_when_asked_and_running(monkeypatch):
    opened = []
    monkeypatch.setattr(mcp.webbrowser, "open", lambda url: opened.append(url) or True)
    monkeypatch.setattr(mcp, "is_running", lambda url: True)
    assert "Opened" not in tool("make_board", PLAN)[0] and not opened
    text, _ = tool("make_board", {**PLAN, "open": True})
    assert "Opened in the browser." in text and unpack(opened[0])["problems"][0]["title"] == PLAN["title"]
    monkeypatch.setattr(mcp, "is_running", lambda url: False)
    text, _ = tool("make_board", {**PLAN, "open": True})
    assert "isn't running" in text and len(opened) == 1


def test_requests_that_make_no_sense_are_refused():
    assert ask("tools/call", {"name": "rm"})["error"]["code"] == -32602
    assert ask("tools/call", {"name": "calculate", "arguments": []})["error"]["code"] == -32602
    assert ask("nope")["error"]["code"] == -32601
    assert mcp.handle({"id": 1})["error"]["code"] == -32600
    assert mcp.handle(7)["error"]["code"] == -32600
    assert mcp.handle({"jsonrpc": "2.0", "id": 3, "result": {}}) is None
    assert [r["id"] for r in mcp.handle([{"id": 1, "method": "ping"}, {"method": "x"}, {"id": 2, "method": "ping"}])] == [1, 2]


def test_a_whole_conversation_over_the_pipe():
    lines = [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-11-25"}},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        "{broken",
        {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "calculate", "arguments": {
            "steps": [{"op": "arithmetic", "label": "½", "params": {"expr": "0.1 + 0.2"}}]}}},
    ]
    sent = "\n".join(x if isinstance(x, str) else json.dumps(x) for x in lines) + "\n"
    done = subprocess.run([sys.executable, "-m", "ucc_math.cli", "mcp"], input=sent.encode(), capture_output=True, timeout=30)
    replies = [json.loads(line) for line in done.stdout.decode("utf-8").splitlines()]
    assert [r["id"] for r in replies] == [1, None, 2]
    assert replies[1]["error"]["code"] == -32700
    assert "Answer: 0.3" in replies[2]["result"]["content"][0]["text"]
    assert done.returncode == 0 and not done.stderr


# ---- the command ----------------------------------------------------------------


@pytest.mark.parametrize("text, answer", [
    ("-3^2", "-9"), ("3/4 + 2/3", "17/12"), ("3x + 5 = 20", "5"), ("x² = 169", "13"), ("2x > 10", "x > 5"), ("x + y = 10; x - y = 2", "6"),
])
def test_calc(capsys, text, answer):
    assert cli.main(["calc", text]) == 0
    assert answer in capsys.readouterr().out


def test_calc_fails_plainly(capsys):
    assert cli.main(["calc", "1/0"]) == 1
    assert "Not worked out" in capsys.readouterr().err


def test_run_and_board(tmp_path, capsys):
    file = tmp_path / "plan.json"
    file.write_text(json.dumps(PLAN), encoding="utf-8")
    assert cli.main(["run", str(file), "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["answer"]["display"] == "5 cans"
    saved = tmp_path / "board.json"
    assert cli.main(["board", str(file), "--save", str(saved)]) == 0
    assert json.loads(saved.read_text(encoding="utf-8"))["app"] == "math-board"
    assert cli.main(["run", str(tmp_path / "none.json")]) == 1
    file.write_text("{", encoding="utf-8")
    assert cli.main(["run", str(file)]) == 1
    assert "isn't valid JSON" in capsys.readouterr().err
