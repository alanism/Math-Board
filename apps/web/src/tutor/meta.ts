// Minimal client for Meta's OpenAI-compatible Chat Completions API (api.meta.ai/v1).
// Retries 429/500/503 with backoff (honouring Retry-After); never retries 4xx otherwise.

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

export type ChatMessage =
  | { role: "developer"; content: string }
  | { role: "user"; content: string | ContentPart[] }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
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
  message: { role: "assistant"; content: string | null; tool_calls?: ToolCall[] };
  finish: string;
  model: string;
}

export class MetaError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const RETRYABLE = new Set([429, 500, 503]);

export interface MetaOptions {
  base: string;
  key: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}

export async function chat(req: ChatRequest, o: MetaOptions): Promise<ChatReply> {
  const fetchImpl = o.fetchImpl ?? fetch;
  const sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  for (let attempt = 0; ; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 90_000);
    let r: Response;
    try {
      r = await fetchImpl(`${o.base}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${o.key}`, "Content-Type": "application/json" },
        body: JSON.stringify(req),
        signal: ctrl.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      const aborted = err instanceof DOMException && err.name === "AbortError";
      throw new MetaError(aborted ? "The tutor took too long to answer." : "Couldn't reach Meta. Check the internet connection.", 0);
    }
    clearTimeout(timer);
    if (r.ok) {
      const body = (await r.json()) as { model?: string; choices?: { message: ChatReply["message"]; finish_reason: string }[] };
      const c = body.choices?.[0];
      if (!c) throw new MetaError("Meta sent an empty answer.", r.status);
      return { message: c.message, finish: c.finish_reason, model: body.model ?? req.model };
    }
    if (RETRYABLE.has(r.status) && attempt < 2) {
      const after = Number(r.headers.get("Retry-After"));
      const wait = Number.isFinite(after) && after > 0 ? Math.min(after * 1000, 20_000) : 500 * 2 ** attempt + Math.random() * 250;
      await sleep(wait);
      continue;
    }
    throw new MetaError(await describe(r), r.status);
  }
}

async function describe(r: Response): Promise<string> {
  let msg = "";
  try {
    msg = ((await r.json()) as { error?: { message?: string } }).error?.message ?? "";
  } catch {
    /* no body */
  }
  switch (r.status) {
    case 401:
      return "Meta didn't accept the key. Check it under Keys.";
    case 402:
      return "Billing isn't set up on this Meta account yet.";
    case 404:
      return "That model isn't available to this key.";
    case 429:
      return "Meta says too many requests. Try again in a moment.";
    default:
      return msg ? `Meta: ${msg}` : `Meta answered with an error (${r.status}).`;
  }
}
