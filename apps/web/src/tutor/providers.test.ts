// Each provider's own words on the wire, from recorded shapes. No network, no real key.
import { describe, expect, it, vi } from "vitest";
import type { ChatMessage, ChatRequest, ToolDef } from "./chat";
import { DEFAULT_SETTINGS, readSettings, type AiSettings } from "./keys";
import { askTutor, defaultTutors, testTutor, textEffort, textModel, tutorReady, type ProviderId } from "./providers";

const settings = (provider: ProviderId, change = {}): AiSettings => {
  const tutors = defaultTutors();
  tutors[provider] = { ...tutors[provider], key: provider === "local" ? "" : "k", ...change };
  return { ...DEFAULT_SETTINGS, provider, tutors };
};
const replying = (...bodies: unknown[]) => {
  const f = vi.fn<typeof fetch>();
  for (const b of bodies) f.mockResolvedValueOnce(b instanceof Response ? b : Response.json(b));
  return f;
};
const sent = async (f: ReturnType<typeof replying>, i = 0) => {
  const [url, init] = f.mock.calls[i];
  return { url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body ?? "null")) };
};

const PIXEL = "data:image/png;base64,iVBORw0KGgo=";
const tool: ToolDef = { type: "function", function: { name: "calculate", description: "d", parameters: { type: "object", properties: {} } } };
const first: ChatMessage[] = [
  { role: "developer", content: "Teach." },
  { role: "user", content: [{ type: "text", text: "How much?" }, { type: "image_url", image_url: { url: PIXEL } }] },
];
const ask = (messages = first): ChatRequest => ({ model: "m", messages, tools: [tool], reasoning_effort: "minimal", max_completion_tokens: 2000 });
/** The second round: the model's turn goes back with what the engine said. */
const next = (message: ChatMessage, id: string): ChatRequest => ask([...first, message, { role: "tool", tool_call_id: id, content: "450" }]);

describe("Claude", () => {
  const thinking = { type: "thinking", thinking: "", signature: "sig" };
  const use = { type: "tool_use", id: "t1", name: "calculate", input: { a: 1 } };
  const reply = (content: unknown[], stop_reason: string) => ({ id: "x", type: "message", role: "assistant", model: "claude-opus-5-6", content, stop_reason, usage: {} });

  it("is asked in its own words, and gets its thinking back untouched", async () => {
    const f = replying(reply([thinking, use], "tool_use"), reply([{ type: "text", text: "450 g" }], "end_turn"));
    const s = settings("claude");
    const chat = askTutor(s, f);
    const r = await chat({ ...ask(), model: textModel(s) });
    const a = await sent(f);
    expect(a.url).toContain("https://api.anthropic.com/v1/messages");
    expect(a.headers.get("Authorization")).toBe("Bearer k");
    expect(a.headers.get("anthropic-dangerous-direct-browser-access")).toBe("true");
    expect(a.body).toMatchObject({ model: "claude-opus-5-6", system: "Teach.", output_config: { effort: "low" }, fallbacks: "default" });
    expect(a.body.messages[0].content[1]).toEqual({ type: "image", source: { type: "base64", media_type: "image/png", data: "iVBORw0KGgo=" } });
    expect(a.body.tools[0]).toMatchObject({ name: "calculate", input_schema: { type: "object" } });
    expect(r.message.tool_calls).toEqual([{ id: "t1", type: "function", function: { name: "calculate", arguments: '{"a":1}' } }]);

    const done = await chat(next(r.message, "t1"));
    const b = await sent(f, 1);
    expect(b.body.messages[1]).toEqual({ role: "assistant", content: [thinking, use] });
    expect(b.body.messages[2]).toEqual({ role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "450" }] });
    expect(b.body).not.toHaveProperty("fallbacks"); // "m" isn't a model known to take it
    expect(done.message.content).toBe("450 g");
  });

  it("runs no tool from an answer that was cut off, and says when it declines", async () => {
    const cut = await askTutor(settings("claude"), replying(reply([use], "max_tokens")))(ask());
    expect(cut.message.tool_calls).toBeUndefined();
    await expect(askTutor(settings("claude"), replying(reply([], "refusal")))(ask())).rejects.toThrow(/declined/);
  });

  it("a wrong key is said plainly", async () => {
    const wrong = () => Response.json({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, { status: 401 });
    await expect(askTutor(settings("claude"), replying(wrong()))(ask())).rejects.toThrow("Claude didn't accept the key");
    expect((await testTutor(settings("claude"), replying(wrong()))).detail).toMatch(/didn't accept the key/);
  });
});

describe("OpenAI", () => {
  const reasoning = { type: "reasoning", id: "rs", summary: [], encrypted_content: "e" };
  const call = { type: "function_call", id: "fc", call_id: "c1", name: "calculate", arguments: "{}" };

  it("is asked through Responses, stores nothing, and gets its own items back", async () => {
    const f = replying({ model: "gpt", status: "completed", output: [reasoning, call] }, { model: "gpt", status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "450 g" }] }] });
    const chat = askTutor(settings("openai"), f);
    const r = await chat(ask());
    const a = await sent(f);
    expect(a.url).toBe("https://api.openai.com/v1/responses");
    expect(a.body).toMatchObject({ instructions: "Teach.", store: false, reasoning: { effort: "low" }, tools: [{ type: "function", name: "calculate", strict: false }] });
    expect(a.body.input).toEqual([{ role: "user", content: [{ type: "input_text", text: "How much?" }, { type: "input_image", image_url: PIXEL, detail: "auto" }] }]);
    const done = await chat(next(r.message, "c1"));
    expect((await sent(f, 1)).body.input.slice(1)).toEqual([reasoning, call, { type: "function_call_output", call_id: "c1", output: "450" }]);
    expect(done.message.content).toBe("450 g");
  });

  it("runs no tool from an answer that was cut off", async () => {
    const r = await askTutor(settings("openai"), replying({ status: "incomplete", output: [call] }))(ask());
    expect(r.message.tool_calls).toBeUndefined();
  });
});

describe("Gemini, OpenRouter and a model on this computer", () => {
  const answer = (message: object) => ({ model: "m", choices: [{ message: { role: "assistant", content: null, ...message }, finish_reason: "stop" }] });
  const call = { id: "c1", type: "function" as const, function: { name: "calculate", arguments: "{}" } };

  it("are asked with the common names, and Gemini gets its signature back", async () => {
    const signed = { ...call, extra_content: { google: { thought_signature: "sig" } } };
    const f = replying(answer({ tool_calls: [signed] }), answer({ content: "450 g" }));
    const chat = askTutor(settings("gemini"), f);
    const r = await chat(ask());
    const a = await sent(f);
    expect(a.url).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect(a.body.messages[0]).toEqual({ role: "system", content: "Teach." });
    expect(a.body.max_tokens).toBeGreaterThanOrEqual(8000);
    expect(a.body.reasoning_effort).toBe("low");
    expect(a.body).not.toHaveProperty("max_completion_tokens");
    await chat(next({ ...r.message }, "c1"));
    expect((await sent(f, 1)).body.messages[2]).toEqual({ role: "assistant", content: null, tool_calls: [signed] });
  });

  it("OpenRouter gets its reasoning back", async () => {
    const f = replying(answer({ tool_calls: [call], reasoning_details: [{ type: "x" }] }), answer({ content: "ok" }));
    const chat = askTutor(settings("openrouter"), f);
    const r = await chat(ask());
    await chat(next(r.message, "c1"));
    expect((await sent(f, 1)).body.messages[2]).toEqual({ role: "assistant", content: null, tool_calls: [call], reasoning_details: [{ type: "x" }] });
  });

  it("a local model needs no key and no thinking setting", async () => {
    const f = replying(answer({ content: "hi" }));
    await askTutor(settings("local", { model: "mine" }), f)(ask());
    const a = await sent(f);
    expect(a.url).toBe("http://localhost:11434/v1/chat/completions");
    expect(a.headers.has("Authorization")).toBe(false);
    expect(a.body).not.toHaveProperty("reasoning_effort");
    const off = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(askTutor(settings("local"), off)(ask())).rejects.toThrow(/Ollama or LM Studio is running/);
  });
});

describe("testing a key", () => {
  it("says which chosen model is missing", async () => {
    const r = await testTutor(settings("meta"), replying({ data: [{ id: "muse-spark-1.3-contributor" }] }));
    expect(r).toMatchObject({ ok: false, detail: expect.stringContaining("muse-wonder-1.0") });
  });
  it("reads Gemini's names, and its way of refusing a key", async () => {
    expect((await testTutor(settings("gemini"), replying({ data: [{ id: "models/gemini-3.8-flash" }, { id: "models/gemini-4-argon" }] }))).ok).toBe(true);
    expect((await testTutor(settings("gemini"), replying(new Response("[]", { status: 400 })))).detail).toMatch(/didn't accept/);
  });
  it("asks OpenRouter about the key itself, and lists only models that use tools", async () => {
    const f = replying({ data: {} }, { data: [{ id: "openrouter/auto", supported_parameters: [] }, { id: "a/b", supported_parameters: ["tools"] }, { id: "c/d", supported_parameters: ["seed"] }] });
    expect(await testTutor(settings("openrouter"), f)).toMatchObject({ ok: true, models: ["openrouter/auto", "a/b"] });
    expect(String(f.mock.calls[0][0])).toBe("https://openrouter.ai/api/v1/key");
  });
  it("lists the models on this computer to choose from", async () => {
    expect(await testTutor(settings("local"), replying({ data: [{ id: "a" }, { id: "b" }] }))).toEqual({ ok: false, models: ["a", "b"], detail: "Found 2 models. Choose one." });
  });
});

describe("settings", () => {
  it("from before there was a choice keep their Meta key and models", () => {
    const s = readSettings({ metaKey: "old", metaModel: "muse-x", metaBase: "http://localhost:8787/v1", elevenKey: "e" });
    expect(s.provider).toBe("meta");
    expect(s.tutors.meta).toMatchObject({ key: "old", model: "muse-x", thinkingModel: "muse-wonder-1.0", base: "http://localhost:8787/v1" });
    expect(s).not.toHaveProperty("metaKey");
    expect(s.elevenKey).toBe("e");
  });
  it("are ready with a key, or with a model on this computer", () => {
    expect([tutorReady(settings("claude")), tutorReady({ ...DEFAULT_SETTINGS }), tutorReady(settings("local")), tutorReady(settings("local", { model: "m" }))]).toEqual([true, false, false, true]);
  });
  it("Thinking picks the other model, or gives the same one longer", () => {
    const think = (id: ProviderId) => ({ ...settings(id), mode: "thinking" as const });
    expect([textModel(think("openai")), textEffort(think("openai"))]).toEqual(["gpt-6.3-astra", "low"]);
    expect([textModel(think("claude")), textEffort(think("claude"))]).toEqual(["claude-opus-5-6", "high"]);
  });
});
