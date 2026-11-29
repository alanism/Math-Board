import { beforeAll, describe, expect, it, vi } from "vitest";
import type { EngineOk, EngineRequest, EngineResponse } from "../engine/protocol";
import { applyResponse, revKey, toRequest } from "../model/plan";
import { FRAMES, fromFrame } from "../model/templates";
import type { Problem } from "../model/types";
import { pyEngine } from "../test/pyodideEngine";
import { guard, allowedFrom } from "./guard";
import { testMetaKey, DEFAULT_SETTINGS } from "./keys";
import { chat, MetaError, type ChatReply, type ChatRequest, type ToolCall } from "./meta";
import { runTurn, toEngineRequest } from "./tutor";

let evaluate: (req: EngineRequest) => Promise<EngineResponse>;
beforeAll(async () => {
  evaluate = await pyEngine();
}, 120_000);

const call = (name: string, args: unknown): ToolCall => ({ id: `call_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content: string): ChatReply => ({ message: { role: "assistant", content }, finish: "stop", model: "muse-spark-1.3-contributor" });
const tools = (...calls: ToolCall[]): ChatReply => ({ message: { role: "assistant", content: null, tool_calls: calls }, finish: "tool_calls", model: "muse-spark-1.3-contributor" });

/** A scripted model: returns the replies in order and records every request. */
function scripted(...replies: ChatReply[]) {
  const seen: ChatRequest[] = [];
  const fn = async (req: ChatRequest) => {
    seen.push(structuredClone(req));
    const r = replies.shift();
    if (!r) throw new Error("script ran out");
    return r;
  };
  return { fn, seen };
}

async function verified(p: Problem): Promise<[Problem, EngineOk]> {
  const out = await evaluate(toRequest(p));
  const q = applyResponse(p, out);
  return [q, out as EngineOk];
}

const recipeCalc = {
  knowns: { flour: { label: "flour", value: "300", unit: "g" }, a: { label: "serves", value: "4", unit: "servings" }, b: { label: "want", value: "6", unit: "servings" } },
  steps: [{ id: "s1", op: "scale", label: "flour for 6", inputs: { amount: "flour", from_count: "a", to_count: "b" } }],
};

describe("tutor turn", () => {
  it("runs calculate in the engine and keeps numbers the engine produced", async () => {
    const [p] = await verified(fromFrame(FRAMES[0]));
    const m = scripted(tools(call("calculate", recipeCalc)), say("Six servings is one and a half times four, so you need 450 g of flour (6 ÷ 4 = 1.5)."));
    const t = await runTurn(p, "ask", "How much flour for 6?", { issue: true, knowns: true, drawing: false }, undefined, { chat: m.fn, evaluate, model: "muse-spark-1.3-contributor", effort: "low" });
    expect(t.calculations).toBe(1);
    expect(t.hidden).toEqual([]);
    expect(t.reply).toContain("450 g");
    // The tool result went back to the model with the matching id.
    const toolMsg = m.seen[1].messages.find((x) => x.role === "tool");
    expect(toolMsg && "tool_call_id" in toolMsg && toolMsg.tool_call_id).toBe("call_calculate");
    expect(m.seen[0].reasoning_effort).toBe("low");
  });

  it("hides a number the engine never produced", async () => {
    const [p] = await verified(fromFrame(FRAMES[0]));
    const m = scripted(say("You need about 460 g of flour."));
    const t = await runTurn(p, "ask", "How much flour?", { issue: true, knowns: true, drawing: false }, undefined, { chat: m.fn, evaluate, model: "m", effort: "low" });
    expect(t.hidden).toEqual(["460"]);
    expect(t.reply).toContain("▢");
  });

  it("hides the final answer in hint mode, even if the model says it", async () => {
    const [p, data] = await verified(fromFrame(FRAMES[1])); // attendance: 25%
    const m = scripted(say("Cut the 40 into equal pieces. How many pieces is the change of 10? (It's 25%.)"));
    const t = await runTurn(p, "hint", "", { issue: true, knowns: true, drawing: false }, data, { chat: m.fn, evaluate, model: "m", effort: "low" });
    expect(t.leakedAnswer).toBe(true);
    expect(t.reply).not.toContain("25%");
    expect(t.reply).toContain("40");
  });

  it("does not hand the answer to the model in hint mode, but does in check mode", async () => {
    const [p, data] = await verified(fromFrame(FRAMES[1]));
    const h = scripted(say("Draw it."));
    await runTurn(p, "hint", "", { issue: true, knowns: true, drawing: false }, data, { chat: h.fn, evaluate, model: "m", effort: "low" });
    expect(JSON.stringify(h.seen[0].messages)).not.toContain("checked answer");
    const c = scripted(say("It grew by 25%: 10 ÷ 40 = 0.25."));
    const t = await runTurn(p, "check", "", { issue: true, knowns: true, drawing: false }, data, { chat: c.fn, evaluate, model: "m", effort: "low" });
    expect(JSON.stringify(c.seen[0].messages)).toContain("Engine's checked answer: 25%");
    expect(t.hidden).toEqual([]);
  });

  it("sends only what the user chose to share", async () => {
    const p: Problem = { ...fromFrame(FRAMES[2]), issue: "SECRET ISSUE TEXT" };
    const m = scripted(say("Draw the walls."));
    await runTurn(p, "ask", "Where do I start?", { issue: false, knowns: true, drawing: false }, undefined, { chat: m.fn, evaluate, model: "m", effort: "low" });
    const sent = JSON.stringify(m.seen[0].messages);
    expect(sent).not.toContain("SECRET ISSUE TEXT");
    expect(sent).toContain("wall height");
  });

  it("checks a proposed frame in the engine before offering it", async () => {
    const p = fromFrame(FRAMES[1]);
    const frame = {
      title: "Attendance",
      want: "growth as a percentage",
      knowns: [{ id: "last", label: "last year", value: "40", unit: "people" }, { id: "now", label: "this year", value: "50", unit: "people" }],
      steps: [{ id: "g", op: "percent_change", label: "growth", inputs: { original: "last", new: "now" } }],
    };
    const m = scripted(tools(call("propose_frame", frame)), say("One step: compare the change with where it started."));
    const t = await runTurn(p, "frame", "", { issue: true, knowns: false, drawing: false }, undefined, { chat: m.fn, evaluate, model: "m", effort: "low" });
    expect(t.frame?.check.ok).toBe(true);
    expect(t.frame?.check.ok && t.frame.check.answer.display).toBe("25%");
    expect(m.seen[0].tools?.map((x) => x.function.name)).toEqual(["propose_frame", "calculate"]);
  });

  it("rejects a frame with an operation Math Board doesn't have", async () => {
    const m = scripted(
      tools(call("propose_frame", { title: "x", want: "y", knowns: [], steps: [{ id: "a", op: "exec", label: "z", inputs: {} }] })),
      say("Sorry."),
    );
    const t = await runTurn(fromFrame(FRAMES[0]), "frame", "", { issue: true, knowns: true, drawing: false }, undefined, { chat: m.fn, evaluate, model: "m", effort: "low" });
    expect(t.frame).toBeUndefined();
    expect(t.frameError).toContain("isn't an operation");
  });

  it("accepts the list form the realtime model fills in", async () => {
    const args = {
      knowns: [
        { id: "around", label: "distance around", value: "14", unit: "m" },
        { id: "h", label: "height", value: "2.5", unit: "m" },
        { id: "open", label: "door and window", value: "4", unit: "m²" },
        { id: "coats", label: "coats", value: "2", unit: "coats" },
        { id: "can", label: "one can covers", value: "10", unit: "m²" },
      ],
      steps: [
        { id: "walls", op: "rectangle_area", label: "walls", inputs: [{ role: "length", ref: "around" }, { role: "width", ref: "h" }] },
        { id: "paint", op: "subtract", label: "to paint", inputs: [{ role: "whole", ref: "walls" }, { role: "part", ref: "open" }] },
        { id: "cover", op: "times", label: "all coats", inputs: [{ role: "count", ref: "coats" }, { role: "each", ref: "paint" }] },
        { id: "cans", op: "round_up_packs", label: "cans", pack: "cans", inputs: [{ role: "need", ref: "cover" }, { role: "per_pack", ref: "can" }] },
      ],
    };
    const out = await evaluate(toEngineRequest(args));
    expect(out.ok && out.answer.display).toBe("7 cans");
    const parts = toEngineRequest({ knowns: [{ id: "a", label: "a", value: "1", unit: "kg" }, { id: "b", label: "b", value: "250", unit: "g" }], steps: [{ id: "t", op: "add", label: "t", inputs: [{ role: "parts", ref: "a" }, { role: "parts", ref: "b" }] }] });
    expect(parts.steps[0].inputs).toEqual({ parts: ["#a", "#b"] });
  });

  it("explains the real failure from 29 Nov: steps with no inputs", async () => {
    const out = await evaluate(toEngineRequest({ knowns: {}, steps: [{ id: "walls", op: "rectangle_area", label: "walls", inputs: {}, params: {} }] }));
    expect(out.ok).toBe(false);
    expect(!out.ok && out.error).toContain("missing: length, width");
  });

  it("validates a list-form frame and reports a missing role", async () => {
    const { parseFrame } = await import("./frame");
    const ok = parseFrame({ title: "t", want: "w", knowns: [{ id: "a", label: "a", value: "40", unit: "people" }, { id: "b", label: "b", value: "50", unit: "people" }], steps: [{ id: "g", op: "percent_change", label: "g", inputs: [{ role: "original", ref: "a" }, { role: "new", ref: "b" }] }] });
    expect(ok.ok && ok.frame.steps[0].inputs).toEqual({ original: "a", new: "b" });
    const bad = parseFrame({ title: "t", want: "w", knowns: [{ id: "a", label: "a", value: "40", unit: "people" }], steps: [{ id: "g", op: "percent_change", label: "g", inputs: [{ role: "original", ref: "a" }] }] });
    expect(!bad.ok && bad.reason).toContain("missing its new");
  });

  it("maps the model's ids to engine references", () => {
    const r = toEngineRequest(recipeCalc);
    expect(r.steps[0].inputs).toEqual({ amount: "#flour", from_count: "#a", to_count: "#b" });
  });
});

describe("number guard", () => {
  it("accepts equal numbers written differently", () => {
    const g = guard("That is 1,800 g, or 0.25 of it, or 25%.", allowedFrom('{"value":"1800"} 1/4 25'));
    expect(g.hidden).toEqual([]);
  });
  it("hides numbers that were never calculated", () => {
    expect(guard("About 37 cans.", allowedFrom("7 cans")).hidden).toEqual(["37"]);
  });
});

describe("spoken numbers", () => {
  it("reads number words as numbers", async () => {
    const { wordsToDigits } = await import("./guard");
    expect(wordsToDigits("You will need eight cans")).toBe("You will need 8 cans");
    expect(wordsToDigits("about four hundred and fifty grams")).toBe("about 450 grams");
    expect(wordsToDigits("twenty-five percent")).toBe("25 percent");
    expect(wordsToDigits("one thousand eight hundred")).toBe("1800");
  });
  it("reads spoken money and decimals", async () => {
    const { wordsToDigits } = await import("./guard");
    expect(wordsToDigits("Each order cost us seven dollars and fifty cents.")).toBe("Each order cost us $7.50.");
    expect(wordsToDigits("twelve dollars")).toBe("$12");
    expect(wordsToDigits("The floor is ten point zero eight square meters")).toBe("The floor is 10.08 square meters");
  });

  it("flags a spoken number the engine didn't give", async () => {
    const { wordsToDigits } = await import("./guard");
    expect(guard(wordsToDigits("You need nine cans."), allowedFrom('{"value":"8"}')).hidden).toEqual(["9"]);
    expect(guard(wordsToDigits("You need eight cans."), allowedFrom('{"value":"8"}')).hidden).toEqual([]);
  });
});

describe("Meta client", () => {
  it("retries 429 using Retry-After, then succeeds", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: "slow down" } }), { status: 429, headers: { "Retry-After": "2" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ model: "m", choices: [{ message: { role: "assistant", content: "hi" }, finish_reason: "stop" }] }), { status: 200 }));
    const waits: number[] = [];
    const r = await chat({ model: "m", messages: [] }, { base: "https://x/v1", key: "k", fetchImpl, sleep: async (ms) => void waits.push(ms) });
    expect(r.message.content).toBe("hi");
    expect(waits).toEqual([2000]);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://x/v1/chat/completions");
    expect((init as RequestInit).headers).toMatchObject({ Authorization: "Bearer k" });
  });

  it("does not retry a rejected key", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("{}", { status: 401 }));
    await expect(chat({ model: "m", messages: [] }, { base: "https://x/v1", key: "k", fetchImpl })).rejects.toBeInstanceOf(MetaError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("key test reports a missing model", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ id: "muse-spark-1.3" }] }), { status: 200 }));
    const r = await testMetaKey({ ...DEFAULT_SETTINGS, metaKey: "k" }, fetchImpl);
    expect(r.ok).toBe(false);
  });
});

describe("keys never leave in exports", () => {
  it("export contains problems only", async () => {
    const { exportBoard } = await import("../model/store");
    const text = JSON.stringify(exportBoard([fromFrame(FRAMES[0])]));
    expect(text).not.toMatch(/metaKey|elevenKey|Bearer/);
    expect(revKey(fromFrame(FRAMES[0]))).toMatch(/:1$/);
  });
});
