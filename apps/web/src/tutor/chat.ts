// The words the tutor and a model exchange, and a small client for the Chat Completions API that
// Meta, Gemini, OpenRouter and models on your own computer all speak. Claude and OpenAI have
// their own (claude.ts, openai.ts); each takes and gives these same shapes.
// Retries 429/500/503 with backoff (honouring Retry-After); never retries 4xx otherwise.

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
  extra_content?: unknown; // Gemini's signature for the thinking behind a call; it wants it back
}

export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

export interface AssistantMessage {
  role: "assistant";
  content: string | null;
  tool_calls?: ToolCall[];
  /** The turn exactly as the provider sent it, thinking included. It goes back unread on the next
   *  round of the same question, and nowhere else. */
  native?: unknown;
}

export type ChatMessage =
  | { role: "developer"; content: string }
  | { role: "user"; content: string | ContentPart[] }
  | AssistantMessage
  | { role: "tool"; tool_call_id: string; content: string };

export interface ToolDef {
  type: "function";
  function: { name: string; description: string; parameters: object };
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  tools?: ToolDef[];
  reasoning_effort?: string;
  max_completion_tokens?: number;
}

export interface ChatReply {
  message: AssistantMessage;
  finish: string;
  model: string;
}

export class TutorError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const RETRYABLE = new Set([429, 500, 503]);

export interface ChatOptions {
  base: string;
  key: string;
  name?: string; // who is asked, for messages: "Gemini"
  /** Meta's own dialect; the others use the older, more widely understood names. */
  dialect?: "meta" | "common";
  /** Whether the model takes a thinking setting at all. */
  effort?: boolean;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}

// Thinking counts towards these limits, and a longer allowance costs nothing unless it's used.
export const ROOM_TO_THINK = 8000;

/** A chat request in the words the provider understands. */
function chatBody(req: ChatRequest, o: ChatOptions): object {
  const messages = req.messages.map((m) => {
    if (m.role === "developer" && o.dialect === "common") return { ...m, role: "system" };
    if (m.role !== "assistant") return m;
    const { native, ...rest } = m;
    return { ...rest, ...(native as object | undefined) };
  });
  if (o.dialect !== "common") return { ...req, messages };
  const { max_completion_tokens, reasoning_effort, ...rest } = req;
  return {
    ...rest,
    messages,
    max_tokens: Math.max(max_completion_tokens ?? 0, ROOM_TO_THINK),
    ...(reasoning_effort && o.effort !== false ? { reasoning_effort: plainEffort(reasoning_effort) } : {}),
  };
}

/** "minimal" is not offered everywhere; "low" is. */
export const plainEffort = (effort: string) => (effort === "minimal" ? "low" : effort);

export async function chat(req: ChatRequest, o: ChatOptions): Promise<ChatReply> {
  const name = o.name ?? "Meta";
  const body = (await post(`${o.base}/chat/completions`, chatBody(req, o), o)) as {
    model?: string;
    choices?: { message: ChatReply["message"] & { reasoning_details?: unknown }; finish_reason: string }[];
  };
  const c = body.choices?.[0];
  if (!c?.message) throw new TutorError(`${name} sent an empty answer.`, 200);
  const { role, content, tool_calls, reasoning_details } = c.message;
  const message: AssistantMessage = { role, content, ...(tool_calls?.length ? { tool_calls } : {}), ...(reasoning_details ? { native: { reasoning_details } } : {}) };
  return { message, finish: c.finish_reason, model: body.model ?? req.model };
}

/** POST with the key, retries and a time limit. Every failure is a TutorError in plain words. */
export async function post(url: string, body: object, o: ChatOptions): Promise<unknown> {
  const name = o.name ?? "Meta";
  const fetchImpl = o.fetchImpl ?? fetch;
  const sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  for (let attempt = 0; ; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 90_000);
    try {
      const r = await fetchImpl(url, {
        method: "POST",
        headers: { ...(o.key ? { Authorization: `Bearer ${o.key}` } : {}), "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (r.ok) return await r.json();
      if (!RETRYABLE.has(r.status) || attempt >= 2) throw new TutorError(explain(name, r.status, await said(r)), r.status);
      const after = Number(r.headers.get("Retry-After"));
      const wait = Number.isFinite(after) && after > 0 ? Math.min(after * 1000, 20_000) : 500 * 2 ** attempt + Math.random() * 250;
      await sleep(wait);
    } catch (err) {
      if (err instanceof TutorError) throw err;
      if (err instanceof DOMException && err.name === "AbortError") throw new TutorError(TOO_LONG, 0);
      if (err instanceof SyntaxError) throw new TutorError(`${name} sent an answer that can't be read.`, 200);
      throw new TutorError(unreachable(name), 0);
    } finally {
      clearTimeout(timer);
    }
  }
}

export const TOO_LONG = "The tutor took too long to answer.";
export const LOCAL_NAME = "the model on this computer";
export const unreachable = (name: string) =>
  name === LOCAL_NAME
    ? "Couldn't reach the model on this computer. Check that Ollama or LM Studio is running."
    : `Couldn't reach ${name}. Check the internet connection.`;

async function said(r: Response): Promise<string> {
  try {
    const body = (await r.json()) as { error?: { message?: string } | string } | { error?: { message?: string } }[];
    const error = (Array.isArray(body) ? body[0] : body)?.error; // Gemini wraps its errors in a list
    return (typeof error === "string" ? error : error?.message) ?? "";
  } catch {
    return "";
  }
}

export function explain(name: string, status: number, msg: string): string {
  const Name = name[0].toUpperCase() + name.slice(1);
  switch (status) {
    case 401:
      return `${Name} didn't accept the key. Check it under Keys.`;
    case 402:
      return `This ${name} account needs billing or credit.`;
    case 404:
      return name === LOCAL_NAME ? "That model isn't on this computer. Choose one under Keys." : "That model isn't available to this key.";
    case 429:
      return `${Name} says too many requests. Try again in a moment.`;
    default:
      return msg ? `${Name}: ${msg.slice(0, 300)}` : `${Name} answered with an error (${status}).`;
  }
}
