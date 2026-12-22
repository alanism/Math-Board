import { describe, expect, it } from "vitest";
import { EMPTY_SKETCH, addStroke, upsertLabel } from "../model/sketch";
import { FRAMES, fromFrame } from "../model/templates";
import { applyDrawActions, boardJson, drawingSvg, MAX_ACTIONS } from "./boardview";
import { allowedFrom, guard } from "./guard";
import { runTurn } from "./tutor";
import type { ChatReply, ChatRequest } from "./chat";

const base = upsertLabel(addStroke(EMPTY_SKETCH, { id: "s1", tool: "line", color: "you", width: 2, points: [0, 0, 100, 0] }), { id: "L1", x: 10, y: -30, ref: "flour", anchor: "s1" });

describe("tutor drawing actions", () => {
  it("adds constructions in the tutor's colour and tied labels", () => {
    const r = applyDrawActions(EMPTY_SKETCH, [
      { do: "add_rect", x1: 20, y1: 20, x2: 300, y2: 120 },
      { do: "add_circle", x1: 400, y1: 70, x2: 450, y2: 70 },
      { do: "add_label", x1: 120, y1: 0, ref: "around" },
      { do: "add_label", x1: 320, y1: 60, ref: "?" },
    ], ["around"]);
    expect(r.errors).toEqual([]);
    expect(r.sketch.strokes.map((s) => [s.tool, s.color])).toEqual([["rect", "grass"], ["circle", "grass"]]);
    expect(r.sketch.labels.map((l) => l.ref)).toEqual(["around", "?"]);
  });

  it("moves and erases the user's marks by id, with labels following", () => {
    const moved = applyDrawActions(base, [{ do: "move", id: "s1", dx: 10, dy: 5 }], ["flour"]).sketch;
    expect(moved.labels[0]).toMatchObject({ x: 20, y: -25 });
    expect(applyDrawActions(base, [{ do: "erase", id: "s1" }], ["flour"]).sketch).toEqual(EMPTY_SKETCH);
  });

  it("rejects bad input instead of guessing", () => {
    const r = applyDrawActions(EMPTY_SKETCH, [
      { do: "add_line", x1: 0, y1: 0, x2: "far", y2: 0 },
      { do: "add_line", x1: 0, y1: 0, x2: 1e9, y2: 0 },
      { do: "move", id: "nope", dx: 1, dy: 1 },
      { do: "teleport" },
      { do: "add_label", x1: 0, y1: 0, ref: "not_a_known" },
    ], []);
    expect(r.sketch.strokes).toEqual([]);
    expect(r.errors).toHaveLength(5);
    expect(r.sketch.labels[0].text).toBe("not_a_known"); // falls back to plain text
  });

  it("caps the number of actions per turn", () => {
    const many = Array.from({ length: MAX_ACTIONS + 5 }, (_, i) => ({ do: "add_line", x1: i, y1: 0, x2: i, y2: 10 }));
    const r = applyDrawActions(EMPTY_SKETCH, many, []);
    expect(r.sketch.strokes).toHaveLength(MAX_ACTIONS);
    expect(r.errors[0]).toContain("Only the first");
  });

  it("hides invented numbers written into text labels", () => {
    const allowed = allowedFrom("300 4 6");
    const r = applyDrawActions(EMPTY_SKETCH, [{ do: "add_label", x1: 0, y1: 0, text: "about 460 g" }], [], (t) => guard(t, allowed).text);
    expect(r.sketch.labels[0].text).toBe("about ▢ g");
  });
});

describe("what the tutor sees", () => {
  it("describes marks with coordinates and hides the answer unless checking", () => {
    const p = { ...fromFrame(FRAMES[0]), sketch: base };
    const j = boardJson(p, undefined, false);
    expect(j.drawing.marks[0]).toMatchObject({ id: "s1", kind: "line", x1: 0, y1: 0, x2: 100, y2: 0 });
    expect(j.drawing.labels[0]).toMatchObject({ id: "L1", tied_to: "flour", points_at: "s1" });
    expect(drawingSvg(base, () => "300 g")).toContain("<svg");
  });

  it("runs a draw turn: the model draws, the board gets one new sketch", async () => {
    const p = fromFrame(FRAMES[2]); // paint a room
    const replies: ChatReply[] = [
      { message: { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "draw_on_board", arguments: JSON.stringify({ actions: [{ do: "add_rect", x1: 20, y1: 20, x2: 580, y2: 120 }, { do: "add_label", x1: 250, y1: -10, ref: "around" }, { do: "add_label", x1: 590, y1: 60, ref: "height" }] }) } }] }, finish: "tool_calls", model: "m" },
      { message: { role: "assistant", content: "I unrolled the four walls into one long rectangle." }, finish: "stop", model: "m" },
    ];
    const seen: ChatRequest[] = [];
    const t = await runTurn(p, "draw", "", { issue: true, knowns: true, drawing: false }, undefined, {
      chat: async (req) => (seen.push(req), replies.shift()!),
      evaluate: async () => ({ ok: false, rev: null, error: "unused" }),
      model: "m",
      effort: "low",
      snapshot: "data:image/png;base64,AAAA",
    });
    expect(t.drawn).toHaveLength(3);
    expect(t.drawing?.strokes).toHaveLength(1);
    expect(seen[0].tools?.map((x) => x.function.name)).toEqual(["draw_on_board", "calculate"]);
    const user = seen[0].messages[1];
    expect(Array.isArray(user.content) && user.content.some((c) => typeof c === "object" && c.type === "image_url")).toBe(true);
  });
});
