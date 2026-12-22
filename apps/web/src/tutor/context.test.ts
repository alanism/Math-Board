// Context first: photos and files, the companion editing the board, homework, and best guesses.
import { beforeAll, describe, expect, it } from "vitest";
import type { EngineRequest, EngineResponse } from "../engine/protocol";
import { sanitizeAttachments } from "../model/attach";
import { FRAMES, fromFrame } from "../model/templates";
import type { Attachment, Problem } from "../model/types";
import { pyEngine } from "../test/pyodideEngine";
import { applyBoardEdits } from "./boardedit";
import { allowedFrom } from "./guard";
import type { ChatReply, ChatRequest, ToolCall } from "./meta";
import { contextBlock } from "./prompt";
import { readingsBlock } from "./read";
import { runTurn } from "./tutor";

let evaluate: (req: EngineRequest) => Promise<EngineResponse>;
beforeAll(async () => {
  evaluate = await pyEngine();
}, 120_000);

let n = 0;
const call = (name: string, args: unknown): ToolCall => ({ id: `c${n++}`, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content: string): ChatReply => ({ message: { role: "assistant", content }, finish: "stop", model: "m" });
const tools = (...calls: ToolCall[]): ChatReply => ({ message: { role: "assistant", content: null, tool_calls: calls }, finish: "tool_calls", model: "m" });
function scripted(...replies: ChatReply[]) {
  const seen: ChatRequest[] = [];
  return { seen, fn: async (req: ChatRequest) => (seen.push(structuredClone(req)), replies.shift() ?? say("(script ran out)")) };
}
const deps = (chat: (r: ChatRequest) => Promise<ChatReply>) => ({ chat, evaluate, model: "m", effort: "low" });
const ALL = { issue: true, knowns: true, drawing: false, files: true };

function blank(issue: string, attachments?: Attachment[]): Problem {
  return { ...fromFrame(FRAMES[0]), issue, knowns: [], steps: [], want: "", attachments };
}
const worksheet: Attachment = {
  id: "a1", kind: "image", name: "quiz.jpg", addedAt: 0,
  data: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
  reading: "1. 3/4 + 2/3 = ____  handwritten: 5/7  red X\n2. 2 + 3 × 4 = ____  handwritten: 14  check mark",
};

describe("the companion edits the board", () => {
  const empty = { title: "t", want: "", knowns: [], steps: [] };

  it("marks a number the user never gave as assumed, and keeps theirs as theirs", () => {
    const r = applyBoardEdits(empty, [
      { do: "set_known", id: "walls", label: "wall area", value: "35", unit: "m²" },
      { do: "set_known", id: "can", label: "one can covers", value: "10", unit: "m²" },
      { do: "set_unknown", text: "cans to buy" },
    ], allowedFrom("The walls are 35 m² in all."));
    expect(r.errors).toEqual([]);
    expect(r.change.knowns.find((k) => k.id === "walls")!.assumed).toBeUndefined();
    expect(r.change.knowns.find((k) => k.id === "can")!.assumed).toBe(true);
    expect(r.summary).toContain("added one can covers = 10 m² (assumed: change it if you know better)");
    expect(r.change.want).toBe("cans to buy");
  });

  it("a number the companion puts on the board is the original, traced to the user's words", () => {
    const r = applyBoardEdits(empty, [{ do: "set_known", id: "rent", label: "rent", value: "1500", unit: "$", source: "rent is $1,500" }], allowedFrom("Our rent is $1,500 a month."));
    expect(r.change.knowns[0]).toMatchObject({ value: "1500", original: "1500", source: "rent is $1,500" });
    // A relabel leaves a what-if the user is trying as it is.
    const trying = { ...empty, knowns: [{ ...r.change.knowns[0], value: "1800" }] };
    const relabel = applyBoardEdits(trying, [{ do: "set_known", id: "rent", label: "monthly rent" }], ["1500"]);
    expect(relabel.change.knowns[0]).toMatchObject({ label: "monthly rent", value: "1800", original: "1500" });
  });

  it("a number the user wrote as a word is theirs, not a guess", () => {
    const r = applyBoardEdits(empty, [{ do: "set_known", id: "people", label: "people", value: "4", unit: "people" }], allowedFrom("Four of us went out for dinner."));
    expect(r.change.knowns[0].assumed).toBeUndefined();
  });

  it("checks steps against the engine's operations and what's on the board", () => {
    const board = applyBoardEdits(empty, [{ do: "set_known", id: "a", label: "a", value: "4", unit: "" }], ["4"]).change;
    const bad = applyBoardEdits(board, [{ do: "set_step", id: "s1", op: "times", label: "x", inputs: [{ role: "count", ref: "a" }, { role: "each", ref: "nope" }] }], []);
    expect(bad.errors[0]).toMatch(/uses "nope", which isn't on the board/);
    const odd = applyBoardEdits(board, [{ do: "set_step", id: "s1", op: "teleport", label: "x", inputs: [] }], []);
    expect(odd.errors[0]).toMatch(/isn't an operation/);
    const noExpr = applyBoardEdits(board, [{ do: "set_step", id: "s1", op: "arithmetic", label: "x", inputs: [] }], []);
    expect(noExpr.errors[0]).toMatch(/needs expr/);
  });

  it("won't remove a known a step still uses, or a step a later step uses", () => {
    let b = applyBoardEdits(empty, [
      { do: "set_known", id: "a", label: "a", value: "4", unit: "" },
      { do: "set_known", id: "b", label: "b", value: "5", unit: "" },
      { do: "set_step", id: "s1", op: "times", label: "a times b", inputs: [{ role: "count", ref: "a" }, { role: "each", ref: "b" }] },
      { do: "set_step", id: "s2", op: "add", label: "plus a", inputs: [{ role: "parts", ref: "s1" }, { role: "parts", ref: "a" }] },
    ], ["4", "5"]);
    expect(b.errors).toEqual([]);
    const r1 = applyBoardEdits(b.change, [{ do: "remove_known", id: "a" }], []);
    expect(r1.errors[0]).toMatch(/used by step s1, s2/);
    const r2 = applyBoardEdits(b.change, [{ do: "remove_step", id: "s1" }], []);
    expect(r2.errors[0]).toMatch(/s2 uses "s1"/);
    b = applyBoardEdits(b.change, [{ do: "remove_step", id: "s2" }, { do: "remove_step", id: "s1" }, { do: "remove_known", id: "b" }], []);
    expect(b.errors).toEqual([]);
    expect(b.change.steps).toEqual([]);
    expect(b.change.knowns.map((k) => k.id)).toEqual(["a"]);
  });
});

describe("start: talk, then the companion sets it up and works it out", () => {
  it("builds the board, calculates, and shows the answer built on a labelled assumption", async () => {
    const p = blank("The bedroom walls are 35 m² and need 2 coats. I only want one trip to the store.");
    const m = scripted(
      tools(call("edit_board", { actions: [
        { do: "set_title", text: "Paint for the bedroom" },
        { do: "set_unknown", text: "cans to buy" },
        { do: "set_known", id: "walls", label: "wall area", value: "35", unit: "m²" },
        { do: "set_known", id: "coats", label: "coats", value: "2", unit: "coats" },
        { do: "set_known", id: "can", label: "one can covers", value: "13", unit: "m²", assumed: true },
        { do: "set_step", id: "cover", op: "times", label: "area to cover", inputs: [{ role: "count", ref: "coats" }, { role: "each", ref: "walls" }] },
        { do: "set_step", id: "cans", op: "round_up_packs", label: "cans to buy", pack: "cans", inputs: [{ role: "need", ref: "cover" }, { role: "per_pack", ref: "can" }] },
      ] })),
      tools(call("calculate", {
        knowns: [{ id: "walls", label: "wall area", value: "35", unit: "m²" }, { id: "coats", label: "coats", value: "2", unit: "coats" }, { id: "can", label: "one can covers", value: "13", unit: "m²" }],
        steps: [
          { id: "cover", op: "times", label: "area", inputs: [{ role: "count", ref: "coats" }, { role: "each", ref: "walls" }] },
          { id: "cans", op: "round_up_packs", label: "cans", pack: "cans", inputs: [{ role: "need", ref: "cover" }, { role: "per_pack", ref: "can" }] },
        ],
      })),
      say("So the real question is one trip, not two. Assuming a can covers 13 m², you need 6 cans. Want to walk through why?"),
    );
    const t = await runTurn(p, "start", "", ALL, undefined, deps(m.fn));
    expect(t.edit?.change.steps.map((s) => s.id)).toEqual(["cover", "cans"]);
    expect(t.edit?.change.knowns.find((k) => k.id === "can")!.assumed).toBe(true);
    expect(t.hidden).toEqual([]);
    expect(t.reply).toContain("6 cans");
    expect(m.seen[0].tools!.map((x) => x.function.name)).toEqual(["edit_board", "calculate"]);
  });
});

describe("homework from a photo", () => {
  it("sends the photo and its reading, and only engine-checked answers survive", async () => {
    const p = blank("", [worksheet]);
    const m = scripted(
      tools(call("calculate", { knowns: [], steps: [{ id: "q1", op: "arithmetic", label: "question 1", inputs: [], expr: "3/4 + 2/3" }] })),
      say("1. It asks you to add 3/4 and 2/3. The mix-up: adding tops and bottoms gives 5/7. The answer is 17/12, which is 1 5/12. It's like 3/4 of a pizza plus 2/3 of another."),
    );
    const t = await runTurn(p, "homework", "", ALL, undefined, deps(m.fn));
    const user = m.seen[0].messages[1];
    expect(Array.isArray(user.content) && user.content.some((c) => c.type === "image_url")).toBe(true);
    expect(JSON.stringify(user.content)).toContain("handwritten: 5/7");
    expect(t.hidden).toEqual([]);
    expect(t.reply).toContain("17/12");
  });

  it("a number slipped into an expression doesn't make the result checked", async () => {
    const p = blank("", [worksheet]);
    const m = scripted(
      tools(call("calculate", { knowns: [], steps: [{ id: "q", op: "arithmetic", label: "q", inputs: [], expr: "3/4 + 997" }] })),
      say("The answer is 997.75."),
    );
    const t = await runTurn(p, "homework", "", ALL, undefined, deps(m.fn));
    expect(t.hidden).toContain("997.75");
  });
});

describe("what the tutor is told", () => {
  it("includes the readings, quoted, and marks assumed knowns", () => {
    const p: Problem = { ...blank("help", [worksheet]), knowns: [{ id: "can", label: "one can covers", value: "10", unit: "m²", assumed: true }] };
    const block = contextBlock(p, ALL);
    expect(block).toContain('Photo "quiz.jpg" (read by the tutor; the user can correct it): "1. 3/4 + 2/3');
    expect(block).toContain("(assumed: a best guess, not the user's)");
    expect(contextBlock(p, { ...ALL, files: false })).not.toContain("quiz.jpg");
  });

  it("text files go in as text, photos only once read", () => {
    expect(readingsBlock([{ ...worksheet, reading: undefined }])).toBeNull();
    expect(readingsBlock([{ id: "t", kind: "text", name: "list.csv", data: "item,price\npaint,32", addedAt: 0 }])).toContain("paint,32");
  });
});

describe("imported attachments", () => {
  it("keeps well-formed photos and text, drops anything else", () => {
    const out = sanitizeAttachments([
      worksheet,
      { id: "x", kind: "image", name: "evil", data: "javascript:alert(1)" },
      { id: "y", kind: "image", name: "svg", data: "data:image/svg+xml;base64,PHN2Zz4=" },
      { id: "z", kind: "text", name: "notes.txt", data: "x".repeat(50_000) },
      { kind: "video", data: "data:video/mp4;base64,AAAA" },
    ])!;
    expect(out.map((a) => a.id)).toEqual(["a1", "z"]);
    expect(out[1].data.length).toBe(20_000);
    expect(sanitizeAttachments(Array.from({ length: 30 }, (_, i) => ({ ...worksheet, id: `a${i}` })))!.length).toBe(12);
  });
});
