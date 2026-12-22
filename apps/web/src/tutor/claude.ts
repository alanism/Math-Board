// Claude, through Anthropic's own SDK. This file is loaded only when Claude is the chosen tutor.
import Anthropic from "@anthropic-ai/sdk";
import { explain, plainEffort, TOO_LONG, TutorError, unreachable, type ChatMessage, type ChatOptions, type ChatReply, type ChatRequest, type ContentPart, type ToolCall } from "./chat";

type Param = Anthropic.Beta.BetaMessageParam;
type Block = Anthropic.Beta.BetaContentBlockParam;

const NAME = "Claude";
const MAX_TOKENS = 16_000; // thinking counts towards it

// If a safety check wrongly stops one of these models, Anthropic may have another Claude model
// answer the same request instead. The other models don't take the setting.
const HAS_FALLBACK = /^claude-(fable-5-[12]|opus-5(-[56])?|sonnet-5-[56])$/;

const client = (o: ChatOptions) =>
  new Anthropic({
    apiKey: o.key,
    authToken: null,
    baseURL: o.base,
    dangerouslyAllowBrowser: true, // the user's own key, on their own device
    timeout: o.timeoutMs ?? 240_000,
    ...(o.fetchImpl ? { fetch: o.fetchImpl, maxRetries: 0 } : {}),
  });

function part(c: ContentPart): Block {
  if (c.type === "text") return c;
  const m = /^data:(image\/(?:png|jpeg|gif|webp));base64,(.+)$/s.exec(c.image_url.url);
  if (!m) throw new TutorError("That picture can't be sent to Claude.", 0);
  return { type: "image", source: { type: "base64", media_type: m[1] as Anthropic.Beta.BetaBase64ImageSource["media_type"], data: m[2] } };
}

function parse(json: string): unknown {
  try {
    return JSON.parse(json || "{}");
  } catch {
    return {};
  }
}

function turns(messages: ChatMessage[]): Param[] {
  const out: Param[] = [];
  let results: Block[] | null = null; // the results of one round go back together
  for (const m of messages) {
    if (m.role === "tool") {
      if (!results) out.push({ role: "user", content: (results = []) });
      results.push({ type: "tool_result", tool_use_id: m.tool_call_id, content: m.content });
      continue;
    }
    results = null;
    if (m.role === "user") out.push({ role: "user", content: typeof m.content === "string" ? m.content : m.content.map(part) });
    if (m.role === "assistant") {
      const plain: Block[] = [
        ...(m.content ? [{ type: "text" as const, text: m.content }] : []),
        ...(m.tool_calls ?? []).map((c) => ({ type: "tool_use" as const, id: c.id, name: c.function.name, input: parse(c.function.arguments) })),
      ];
      out.push({ role: "assistant", content: (m.native as Block[] | undefined) ?? plain });
    }
  }
  return out;
}

export async function askClaude(req: ChatRequest, o: ChatOptions): Promise<ChatReply> {
  let r: Anthropic.Beta.BetaMessage;
  try {
    r = await client(o).beta.messages.create({
      model: req.model,
      max_tokens: MAX_TOKENS,
      system: req.messages.flatMap((m) => (m.role === "developer" ? [m.content] : [])).join("\n\n"),
      messages: turns(req.messages),
      tools: req.tools?.map((t) => ({ name: t.function.name, description: t.function.description, input_schema: t.function.parameters as Anthropic.Beta.BetaTool.InputSchema })),
      output_config: { effort: plainEffort(req.reasoning_effort ?? "medium") as Anthropic.Beta.BetaOutputConfig["effort"] },
      cache_control: { type: "ephemeral" }, // a question takes several rounds, each repeating the last
      ...(HAS_FALLBACK.test(req.model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });
  } catch (err) {
    throw plainly(err);
  }
  if (r.stop_reason === "refusal") throw new TutorError("Claude declined to answer that. Try putting it another way.", 200);
  const calls = r.stop_reason !== "tool_use" ? [] : r.content.flatMap((b): ToolCall[] =>
    b.type === "tool_use" ? [{ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input) } }] : []);
  const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return {
    message: { role: "assistant", content: text || null, ...(calls.length ? { tool_calls: calls } : {}), native: r.content },
    finish: r.stop_reason ?? "",
    model: r.model,
  };
}

/** The models this key can use. */
export async function claudeModels(o: ChatOptions): Promise<string[]> {
  try {
    return (await client(o).models.list({ limit: 100 })).data.map((m) => m.id);
  } catch (err) {
    throw plainly(err);
  }
}

function plainly(err: unknown): TutorError {
  if (err instanceof Anthropic.APIConnectionTimeoutError) return new TutorError(TOO_LONG, 0);
  if (err instanceof Anthropic.APIConnectionError) return new TutorError(unreachable(NAME), 0);
  if (err instanceof Anthropic.APIError) {
    const body = err.error as { error?: { message?: string } } | undefined;
    return new TutorError(explain(NAME, err.status ?? 0, body?.error?.message ?? ""), err.status ?? 0);
  }
  return err instanceof TutorError ? err : new TutorError("Something went wrong asking Claude.", 0);
}
